from datetime import UTC, datetime
from pathlib import Path

import pytest

from observatorio import sector_credit as sc
from observatorio.client import TransientAPIError
from scripts import update_sector_credit as update

NOW = datetime(2012, 6, 10, tzinfo=UTC)


class Source:
    def __init__(self, last=4):
        self.last = dict.fromkeys(sc.CODES, last)
        self.values = {a["code"]: 100 for s in sc.SECTORS for a in s["activities"]}
        for sector in sc.SECTORS:
            if sector["code"]:
                self.values[sector["code"]] = 100 * len(sector["activities"]) or 500
        services = next(s for s in sc.SECTORS if s["key"] == "services")
        self.values[sc.SERVICES] = 100 * len(services["activities"]) + sum(
            self.values[c] for c in (sc.COMMERCE, sc.TRANSPORT, sc.GOVERNMENT))

    def fetch(self, code, start, end):
        return [{"data": f"01/{m:02d}/2012", "valor": str(self.values[code])} for m in range(2, 1 + self.last[code])]


def test_catalog_has_each_series_once():
    assert len(sc.CODES) == len(set(sc.CODES)) == 38
    assert not {22028, 22029} & set(sc.CODES)


def test_published_history():
    data = sc.load_sector_credit(Path(__file__).resolve().parents[1])
    assert data["dates"][0] == "2012-02-01" and data["dates"][-1] >= "2026-10-01"


def test_collect_and_publish(tmp_path):
    data = sc.collect(Source(), NOW)
    assert data["dates"] == ["2012-02-01", "2012-03-01", "2012-04-01"]
    assert sc.publish(tmp_path, data)
    assert not sc.publish(tmp_path, data)
    with pytest.raises(ValueError, match="anterior"):
        sc.publish(tmp_path, sc.collect(Source(3), NOW))


@pytest.mark.parametrize("code,delta,match", [
    (22043, 50, "não somam Indústria"), (27732, 50, "não somam Comércio"), (27729, -50, "não somam Transportes"),
    (sc.SERVICES, 50, "não somam Demais"), (22041, -100, "zerado"), (22027, -600, "inválido"),
])
def test_rejects_inconsistent_values(code, delta, match):
    source = Source()
    source.values[code] += delta
    with pytest.raises(ValueError, match=match):
        sc.collect(source, NOW)


def test_accepts_rounding_and_waits_for_partial_release():
    source = Source()
    source.values[22043] += 9
    sc.collect(source, NOW)
    source.last[27730] = 3
    with pytest.raises(ValueError, match="divergente"):
        sc.collect(source, NOW)


def test_rejects_changed_catalog():
    data = sc.collect(Source(), NOW)
    with pytest.raises(ValueError, match="Catálogo"):
        sc.validate({**data, "sectors": sc.SECTORS[1:]})


@pytest.mark.parametrize("error,code", [(TransientAPIError("fora"), 75), (ValueError("ruim"), 1)])
def test_failure_preserves_published_file(tmp_path, monkeypatch, capsys, error, code):
    def fail(*_):
        raise error

    monkeypatch.setattr(update, "ROOT", tmp_path)
    monkeypatch.setattr(update, "collect", fail)
    assert update.main() == code
    assert "Coleta preservada" in capsys.readouterr().err
    assert not (tmp_path / sc.FILE).exists()
