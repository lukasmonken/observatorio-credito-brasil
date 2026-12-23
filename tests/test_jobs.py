from datetime import UTC, datetime
from pathlib import Path

import pytest

from observatorio import jobs
from observatorio.client import TransientAPIError
from scripts import update_jobs as update

NOW = datetime(2026, 1, 1, tzinfo=UTC)


class Source:
    def __init__(self, months=3):
        self.months = months
        self.values = {item["code"]: 100 for item in jobs.ACTIVITIES}
        self.values |= {item["code"]: 2000 for item in jobs.SECTORS}
        self.values[jobs.TOTAL] = 2000 * len(jobs.SECTORS) + 15

    def fetch(self, code, start, end):
        return [{"data": f"01/{m:02d}/2020", "valor": f"{self.values[code]}.00"} for m in range(1, 1 + self.months)]


def test_catalog_has_no_subtotal_among_sectors():
    codes = [item["code"] for item in jobs.SECTORS]
    assert len(codes) == 7 and len(jobs.ACTIVITIES) == 11 and len(set(jobs.CODES)) == 19
    # Eletricidade e água já compõem a série conjunta.
    assert not {28768, 28769} & set(jobs.CODES)


def test_published_history():
    data = jobs.load_jobs(Path(__file__).resolve().parents[1])
    assert data["dates"][0] == "2020-01-01" and len(data["dates"]) >= 82


def test_publish_ignores_same_data_and_blocks_regression(tmp_path):
    data = jobs.collect(Source(), NOW)
    assert data["dates"] == ["2020-01-01", "2020-02-01", "2020-03-01"]
    assert jobs.publish(tmp_path, data)
    before = (tmp_path / jobs.FILE).read_bytes()
    assert not jobs.publish(tmp_path, {**data, "collected_at": "2026-01-02T00:00:00+00:00"})
    with pytest.raises(ValueError, match="anterior"):
        jobs.publish(tmp_path, jobs.collect(Source(2), NOW))
    assert (tmp_path / jobs.FILE).read_bytes() == before


@pytest.mark.parametrize("code,value,match", [
    (28764, 9000, "não somam"), (28773, 1500, "superam"), (28771, 0, "inválido"), (28771, 2000.5, "inválido"),
    (28771, -1, "inválido"), (jobs.TOTAL, "NaN", "inválido"),
])
def test_rejects_inconsistent_values(code, value, match):
    source = Source()
    source.values[code] = value
    source.fetch = lambda c, *_: [{"data": "01/01/2020", "valor": str(source.values[c])}]
    with pytest.raises(ValueError, match=match):
        jobs.collect(source, NOW)


def test_partial_release_waits():
    source = Source()
    fetch = source.fetch
    source.fetch = lambda code, start, end: fetch(code, start, end)[: 2 if code == 28783 else 3]
    with pytest.raises(ValueError, match="divergente"):
        jobs.collect(source, NOW)


def test_source_failure_keeps_previous_file(tmp_path, monkeypatch):
    monkeypatch.setattr(update, "ROOT", tmp_path)
    jobs.publish(tmp_path, jobs.collect(Source(), NOW))
    before = (tmp_path / jobs.FILE).read_bytes()

    def fail(*_):
        raise TransientAPIError("fora do ar")
    source = Source()
    source.fetch = fail
    monkeypatch.setattr(update, "SGSClient", lambda *_, **__: source)
    assert update.main() == 75
    assert (tmp_path / jobs.FILE).read_bytes() == before
