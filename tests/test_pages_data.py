import hashlib
import json
from pathlib import Path
import shutil

import pyarrow as pa
import pyarrow.parquet as pq
import pytest

from observatorio.revisions import read_history
from scripts.build_pages_data import build_data, split_last_comparison

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def source(tmp_path):
    pointer = json.loads((ROOT / 'data/processed/latest.json').read_text())
    shutil.copytree(ROOT / pointer['path'], tmp_path / pointer['path'])
    (tmp_path / 'data/processed/latest.json').write_text(json.dumps(pointer))
    (tmp_path / 'docs').mkdir()
    shutil.copyfile(ROOT / 'docs/metodologia.md', tmp_path / 'docs/metodologia.md')
    return tmp_path


def test_public_package_preserves_values_and_integrity(source):
    result = build_data(source, source / 'output')
    config = json.loads((source / 'output/site.json').read_text())
    content = (source / 'output' / config['data']).read_bytes()
    assert hashlib.sha256(content).hexdigest() == config['sha256']
    assert result['manifest']['rows'] == len(result['rows'])
    assert len(result['catalog']) == result['manifest']['series']
    assert set(result['freshness']) == {str(s['code']) for s in result['catalog']}
    for code, window in result['freshness'].items():
        latest = max(r["date"] for r in result["rows"] if r["code"] == int(code) and r["original"] is not None)
        assert latest == window["reference"] <= window["end"] < window["deadline"]
        assert window["basis"]
    assert all(set(row) <= {'code', 'date', 'reference_period', *result['labels']} for row in result['rows'])
    assert any(row['original'] == 0 for row in result['rows'])
    assert any(row.get('diff_pp') is None for row in result['rows'])
    assert 'NaN' not in content.decode()
    assert set(p.name for p in (source / 'output').iterdir()) == {
        'site.json', config['data'], config['parquet']['file'], config['history']['file']}


def test_revision_history_is_separate_and_keeps_every_event(source):
    pointer = json.loads((source / 'data/processed/latest.json').read_text())
    manifest = json.loads((source / pointer['path'] / 'manifest.json').read_text())
    events, meta = read_history(source / pointer['path'], manifest)
    output = source / 'output'
    result = build_data(source, output)
    config = json.loads((output / 'site.json').read_text())
    raw = (output / config['history']['file']).read_bytes()
    assert result['history_file'] == config['history']
    assert hashlib.sha256(raw).hexdigest() == config['history']['sha256']
    assert config['history']['file'] == f"history-{config['history']['sha256'][:16]}.json"
    assert json.loads(raw) == {'schema_version': 1, 'snapshot_id': config['snapshot_id'], 'events': events.to_dict('records')}
    assert result['history_meta'] == meta
    last = meta['comparisons'][-1]
    assert len(result['history']) == sum(last['counts'].values())


def test_initial_payload_carries_only_the_last_comparison():
    events = [{'snapshot_id': 'b'}, {'snapshot_id': 'c'}, {'snapshot_id': 'c'}]
    meta = {'comparisons': [{'snapshot_id': 'b'}, {'snapshot_id': 'c'}]}
    assert split_last_comparison(events, meta) == events[1:]
    assert split_last_comparison(events[:1], meta) == []
    assert split_last_comparison([], {'comparisons': []}) == []
    assert split_last_comparison([], None) == []


def test_ifdata_is_checked_and_loaded_separately(source):
    from observatorio.ifdata import TARGET
    (source / TARGET).parent.mkdir()
    shutil.copyfile(ROOT / TARGET, source / TARGET)
    output = source / "output"
    result = build_data(source, output)
    config = json.loads((output / "site.json").read_text())
    assert result["ifdata_file"] == config["ifdata"]
    assert "rows" not in config["ifdata"]
    raw = (output / config["ifdata"]["file"]).read_bytes()
    assert hashlib.sha256(raw).hexdigest() == config["ifdata"]["sha256"]
    published, original = json.loads(raw), json.loads((source / TARGET).read_bytes())
    assert len(raw) < (source / TARGET).stat().st_size * .6
    lists = []
    for name, values in zip(published["columns"], published["values"], strict=True):
        if name in ("code", "name", "kind", "caveat"):
            values = [value for value, times in values for _ in range(times)]
        lists.append(values)
    # Mesmas linhas e mesmos valores da base validada, sem arredondamento.
    rows = [list(row) for row in zip(*lists, strict=True)]
    assert published["count"] == len(rows) and published["columns"] == original["columns"]
    assert sorted(rows, key=lambda r: r[:2]) == sorted(original["rows"], key=lambda r: r[:2])
    for key in ("source_url", "collected_at", "rows_sha256"):
        assert published[key] == original[key]


def test_public_parquet_matches_json(source):
    output = source / "output"
    payload = build_data(source, output)
    config = json.loads((output / "site.json").read_text())
    descriptor = config["parquet"]
    assert descriptor == payload["parquet"]
    path = output / descriptor["file"]
    assert hashlib.sha256(path.read_bytes()).hexdigest() == descriptor["sha256"]
    table = pq.read_table(path)
    assert table.schema.metadata[b"snapshot_id"].decode() == config["snapshot_id"]
    assert table.schema.field("date").type == pa.date32()
    catalog = {s["code"]: s for s in payload["catalog"]}
    for row, expected in zip(table.to_pylist(), payload["rows"], strict=True):
        for key in ("name", "source", "unit", "frequency", "source_url"):
            assert row.pop(key) == catalog[row["code"]][key]
        row["date"] = row["date"].isoformat()
        assert row == expected


def test_corrupt_snapshot_cannot_be_published(source):
    pointer = json.loads((source / 'data/processed/latest.json').read_text())
    (source / pointer['path'] / 'analytics.csv').write_text('corrompido')
    with pytest.raises(ValueError):
        build_data(source, source / 'output')
    assert not (source / 'output/site.json').exists()


def test_invalid_monitoring_keeps_valid_data_with_warning(source):
    (source / 'data/processed/monitoring.json').write_text('{invalid')
    result = build_data(source, source / 'output')
    assert result['monitoring'] is None
    assert result['monitoring_error']
    assert result['rows']


def test_monitoring_exports_only_operational_fields(source):
    (source / 'data/processed/monitoring.json').write_text(json.dumps({
        'status': 'success', 'stage': 'snapshot_validado', 'private_diagnostic': 'not-public',
    }))
    result = build_data(source, source / 'output')
    assert result['monitoring'] == {'status': 'success', 'stage': 'snapshot_validado'}


def test_ibge_package_is_separate_and_hash_verified(source):
    from tests.test_inflation_detail import response
    from observatorio.inflation_detail import normalize, publish
    publish(source, {'7060': normalize('7060', [response()])})
    result = build_data(source, source / 'output')
    descriptor = result['inflation_files']['7060']
    content = (source / 'output' / descriptor['file']).read_bytes()
    assert hashlib.sha256(content).hexdigest() == descriptor['sha256']
    assert json.loads(content)['table'] == '7060'
    config = json.loads((source / 'output/site.json').read_text())
    assert config['inflation'] == [descriptor]
    assert all('location' not in row for row in result['rows'])


def test_treasury_preserves_official_rows_and_sgs_snapshot(source):
    output = source / 'output'
    baseline = build_data(source, output)
    assert 'treasury' not in baseline
    previous = json.loads((output / 'site.json').read_text())
    path = Path('data/treasury/central.json')
    (source / path).parent.mkdir()
    shutil.copyfile(ROOT / path, source / path)
    expected = json.loads((ROOT / path).read_text())

    result = build_data(source, output)
    config = json.loads((output / 'site.json').read_text())
    content = (output / config['data']).read_bytes()
    assert hashlib.sha256(content).hexdigest() == config['sha256'] != previous['sha256']
    assert json.loads(content)['treasury'] == expected
    for key in ('manifest', 'catalog', 'rows', 'freshness', 'parquet'):
        assert result[key] == baseline[key]


def test_invalid_treasury_balance_blocks_publication(source):
    path = Path('data/treasury/central.json')
    treasury = json.loads((ROOT / path).read_text())
    treasury['rows'][-1]['primary'] += 1
    (source / path).parent.mkdir()
    (source / path).write_text(json.dumps(treasury))
    with pytest.raises(ValueError, match='Identidade do RTN.*primary'):
        build_data(source, source / 'output')
    assert not (source / 'output/site.json').exists()


def test_public_data_hash_changes_only_with_content(source):
    output = source / 'output'
    regional = source / 'data/regional/desocupacao.json'
    regional.parent.mkdir()
    rows = [{'level': 'N1', 'name': 'Brasil', 'rates': {'202602': 5.4}}]
    regional.write_text(json.dumps(rows))

    def build_pointer():
        build_data(source, output)
        return json.loads((output / 'site.json').read_text())

    first = build_pointer()
    second = build_pointer()
    assert first['built_at'] != second['built_at']
    assert first['sha256'] == second['sha256']
    assert first['data'] == second['data']

    rows[0]['rates']['202602'] = 5.5
    regional.write_text(json.dumps(rows))
    revised = build_pointer()
    assert revised['sha256'] != first['sha256']
    assert revised['data'] != first['data']


def test_extension_files_are_independent_and_verified(source):
    shutil.copytree(ROOT / "data/extensions", source / "data/extensions")
    output = source / "out"
    payload = build_data(source, output)
    config = json.loads((output / "site.json").read_bytes())
    assert set(config["extensions"]) == {"bank_rates", "housing", "credit_detail", "credit_states", "comex", "jobs", "informality", "savings", "sector_credit", "world", "minimum_wage", "state_income", "state_gdp", "treasury_direct", "pix", "bank_fees", "state_retail", "exchange_rates", "bank_rates_history", "public_accounts"}
    assert config["extensions"] == payload["extensions"]
    assert payload["ibge_calendar"] == json.loads((source / "data/extensions/ibge_calendar.json").read_bytes())
    for name, descriptor in config["extensions"].items():
        assert name not in payload
        content = (output / descriptor["file"]).read_bytes()
        assert hashlib.sha256(content).hexdigest() == descriptor["sha256"]
        assert json.loads(content) == json.loads((source / f"data/extensions/{name}.json").read_bytes())


def test_inflation_partition_retains_every_row_once(tmp_path):
    from scripts.build_pages_data import partition_inflation
    rows = [["2026-05-01", "1", "4"], ["2026-05-01", "3501", "1"], ["2026-05-01", "3501", "4"]]
    dataset = dict(categories={"1": {"level": 1}, "4": {"level": 4}}, rows=rows, table="7060", name="IPCA")
    header = partition_inflation(tmp_path, dataset)
    base = json.loads((tmp_path / header["file"]).read_bytes())
    regional = header["regional"]["3501"]
    content = (tmp_path / regional["file"]).read_bytes()
    assert hashlib.sha256(content).hexdigest() == regional["sha256"]
    assert base["regional"] == header["regional"]
    assert base["rows"] + json.loads(content)["rows"] == rows
