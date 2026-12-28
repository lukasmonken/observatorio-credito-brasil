"""Cobertura de habitação, validação das fontes e preservação da publicação."""

from copy import deepcopy
from datetime import datetime
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path

import openpyxl
import pytest
import requests

from observatorio import housing

ROOT = Path(__file__).resolve().parents[1]


def test_housing_coverage():
    data = housing.load_housing(ROOT)
    assert len(data["prices"]["sale"]) >= 57
    assert len(data["prices"]["rent"]) >= 37
    assert len(data["prices"]["business-rent"]) >= 11
    assert len(data["prices"]["business-sale"]) >= 11
    assert len(data["costs"]) == 28
    assert data["loans"][0][0] == "2022-01-01"
    assert all(row[1] > 0 for row in data["loans"])


def _workbook(title="Preço médio (R$/m²)", summary_price=4450):
    book = openpyxl.Workbook()
    summary = book.active
    summary.title = "Resumo"
    sheet = book.create_sheet(housing.INDEX)
    sheet.cell(1, 2, housing.INDEX)
    sheet.cell(4, 2, "Data")
    sheet.cell(5, 2, datetime(2026, 2, 1))
    for key, (idx, mom, yoy, price, check) in housing.SEGMENTS.items():
        sheet.cell(
            1,
            idx + 1,
            "Imóveis comerciais"
            if key.startswith("business")
            else "Imóveis residenciais",
        )
        sheet.cell(2, idx + 1, "Venda" if key.endswith("sale") else "Locação")
        for j, name in zip(
            (idx, mom, yoy, price),
            ("Número-Índice", "Var. mensal (%)", "Var. em 12 meses (%)", title),
        ):
            sheet.cell(3, j + 1, name)
            sheet.cell(4, j + 1, "Total")
        if key == "sale":
            sheet.cell(5, price + 1, 4450)
            sheet.cell(5, mom + 1, -0.012)
            sheet.cell(5, yoy + 1, ".")
            summary.cell(6, check + 1, datetime(2026, 2, 1))
            summary.cell(7, 1, housing.INDEX)
            summary.cell(7, check + 1, summary_price)
    sheet.cell(4, 56, "Total")
    out = BytesIO()
    book.save(out)
    return out.getvalue()


def test_fipe_units_missing_and_negative_values():
    data = housing.parse_fipe(_workbook())
    assert data["sale"][housing.INDEX] == [["2026-02-01", 4450, -1.2, None]]
    assert data["rent"] == {}
    with pytest.raises(ValueError, match="Colunas"):
        housing.parse_fipe(_workbook(title="Venda total"))
    with pytest.raises(ValueError, match="Resumo"):
        housing.parse_fipe(_workbook(summary_price=4000))


def test_sinapi_ids_not_column_order():
    raw = []
    for code, value in zip(housing.VARIABLES, [2000, 1200, 800, 0.12, 5.1]):
        series = {
            "localidade": {"nome": "Brasil", "nivel": {"id": "N1"}},
            "serie": {"202602": str(value)},
        }
        raw.append(
            {
                "id": code,
                "unidade": housing.VARIABLES[code],
                "resultados": [{"series": [series]}],
            }
        )
    assert housing.parse_sinapi(json.dumps(raw[::-1]).encode()) == {
        "Brasil": [["2026-02-01", 2000, 1200, 800, 0.12, 5.1]]
    }
    raw[0]["unidade"] = "%"
    with pytest.raises(ValueError, match="unidade"):
        housing.parse_sinapi(json.dumps(raw).encode())


def test_sgs_rejects_calendar_mismatch():
    raw = {key: b'[{"data":"01/01/2026","valor":"10.01"}]' for key in housing.CODES}
    assert housing.parse_loans(raw) == [["2026-01-01", 10.01, 10.01]]
    raw["20704"] = b'[{"data":"01/02/2026","valor":"25000"}]'
    with pytest.raises(ValueError, match="divergentes"):
        housing.parse_loans(raw)


def _sidra(costs):
    return [{"D2N": "Variável", "D3N": "Mês"}] + [
        {
            "D1N": name, "NC": "1" if name == "Brasil" else "3",
            "D2C": code, "MN": housing.VARIABLES[code], "V": str(value),
            "D3C": ref[:7].replace("-", ""),
        }
        for name, rows in costs.items()
        for ref, *values in rows
        for code, value in zip(housing.VARIABLES, values)
    ]


def test_sinapi_sidra_fallback_keeps_values_and_provenance(monkeypatch):
    data = housing.load_housing(ROOT)
    raw = json.dumps(_sidra(data["costs"])).encode()
    calls = []

    def fetch(session, url):
        calls.append(url)
        if url.startswith(housing.SINAPI):
            response = requests.Response()
            response.status_code = 403
            response.raise_for_status()
        return raw if url.startswith(housing.SIDRA) else b"fixture"

    monkeypatch.setattr(housing, "_fetch", fetch)
    monkeypatch.setattr(housing, "parse_fipe", lambda _: data["prices"])
    monkeypatch.setattr(housing, "parse_loans", lambda _: data["loans"])
    result = housing.collect()
    year = datetime.fromisoformat(result["collected_at"]).year
    assert calls[-2:] == [
        housing.source_urls(year)["sinapi"],
        housing.source_urls(year, sidra=True)["sinapi"],
    ]
    # O pedido ao Banco Central leva as datas. A fonte publicada continua com o endereço da série.
    banks = [url for url in calls if "bcb.gov.br" in url]
    assert len(banks) == 2 and all("&dataInicial=01/01/2022&dataFinal=" in url for url in banks)
    assert {result["sources"][code]["url"] for code in housing.CODES} == {url.split("&")[0] for url in banks}
    assert result["costs"] == data["costs"]
    assert result["sources"]["sinapi"] == {
        "url": calls[-1], "sha256": sha256(raw).hexdigest()
    }
    result["sources"]["sinapi"]["url"] += "/other"
    with pytest.raises(ValueError, match="Origem"):
        housing.validate(result)


@pytest.mark.parametrize("invalid", ["unit", "duplicate", "missing", "level", "date"])
def test_sidra_rejects_inconsistent_cells(invalid):
    cells = _sidra({"Brasil": [["2026-01-01", 100, 60, 40, -0.1, 1.8]]})
    if invalid == "unit":
        cells[1]["MN"] = "%"
    elif invalid == "duplicate":
        cells.append(cells[1])
    elif invalid == "missing":
        cells.pop()
    elif invalid == "level":
        cells[1]["NC"] = "3"
    else:
        cells[1]["D3C"] = "20262"
    with pytest.raises(ValueError):
        housing.parse_sidra(json.dumps(cells).encode())


def test_invalid_aggregate_does_not_trigger_second_source(monkeypatch):
    def fetch(session, url):
        assert not url.startswith(housing.SIDRA)
        return b"[]"

    monkeypatch.setattr(housing, "_fetch", fetch)
    monkeypatch.setattr(housing, "parse_fipe", lambda _: {})
    with pytest.raises(ValueError, match="incompletas"):
        housing.collect()


@pytest.mark.parametrize(
    "invalid", ["missing", "component", "gap", "regression", "number", "source"]
)
def test_invalid_or_receding_data_never_overwrites(tmp_path, invalid):
    data = housing.load_housing(ROOT)
    target = tmp_path / housing.TARGET
    assert housing.publish(tmp_path, data)
    before = target.read_bytes()
    assert not housing.publish(tmp_path, data)
    changed = deepcopy(data)
    if invalid == "missing":
        del changed["prices"]["sale"]["São Paulo"]
    elif invalid == "component":
        changed["costs"]["Brasil"][0][1] += 25
    elif invalid == "gap":
        del changed["loans"][1]
    elif invalid == "regression":
        changed["loans"].pop()
    elif invalid == "number":
        changed["loans"][-1][1] = float("nan")
    else:
        changed["sources"]["fipe"]["url"] = "https://example.org"
    with pytest.raises(ValueError):
        housing.publish(tmp_path, changed)
    assert target.read_bytes() == before


def drop(data, *cities, segments=housing.SEGMENTS):
    changed = deepcopy(data)
    for segment in segments:
        for city in cities:
            changed["prices"][segment].pop(city, None)
    return changed


def test_few_cities_may_leave_the_source(tmp_path, caplog):
    data = housing.load_housing(ROOT)
    small = [c for c in data["prices"]["sale"] if c not in (housing.INDEX, "São Paulo")]
    changed = drop(data, *small[:3])
    changed["loans"][-1][1] += 1
    assert housing.publish(tmp_path, data)
    assert housing.publish(tmp_path, changed)
    # O resto da coleta segue, e o registro diz quem saiu.
    saved = housing.load_housing(tmp_path)
    assert saved["loans"] == changed["loans"] and not set(small[:3]) & saved["prices"]["sale"].keys()
    assert all(city in caplog.text for city in small[:3])


@pytest.mark.parametrize("case", ["four", "index", "sao_paulo", "shorter", "state"])
def test_larger_losses_are_still_refused(tmp_path, case):
    data = housing.load_housing(ROOT)
    small = [c for c in data["prices"]["sale"] if c not in (housing.INDEX, "São Paulo")]
    assert housing.publish(tmp_path, data)
    before = (tmp_path / housing.TARGET).read_bytes()
    changed = drop(data, *{"four": small[:4], "index": [housing.INDEX], "sao_paulo": ["São Paulo"]}.get(case, []),
                   segments=["rent"] if case == "index" else housing.SEGMENTS)
    if case == "shorter":
        del changed["prices"]["sale"][small[0]][0]
    if case == "state":
        del changed["costs"]["Acre"]
    with pytest.raises(ValueError, match="regrediu|incompleta|27 UFs"):
        housing.publish(tmp_path, changed)
    assert (tmp_path / housing.TARGET).read_bytes() == before


def test_failure_during_write_keeps_last_valid_file(tmp_path, monkeypatch):
    data = housing.load_housing(ROOT)
    housing.publish(tmp_path, data)
    data["loans"][0][1] += 1

    def fail(*args, **kwargs):
        raise OSError("disco cheio")

    monkeypatch.setattr(json, "dump", fail)
    with pytest.raises(OSError):
        housing.publish(tmp_path, data)
    assert housing.load_housing(tmp_path) != data
    assert list((tmp_path / housing.TARGET).parent.iterdir()) == [
        tmp_path / housing.TARGET
    ]


def test_transient_errors_have_bounded_retries(monkeypatch):
    def fail(session, url):
        retry = session.get_adapter(url).max_retries
        assert retry.total == 2 and {429, 500, 503}.issubset(retry.status_forcelist)
        raise requests.Timeout("indisponível")

    monkeypatch.setattr(housing, "_fetch", fail)
    with pytest.raises(requests.Timeout):
        housing.collect()
