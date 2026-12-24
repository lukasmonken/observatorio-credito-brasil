from datetime import UTC, datetime
from pathlib import Path

import pytest

from observatorio import savings
from observatorio.client import TransientAPIError
from scripts import update_savings as update

NOW = datetime(2012, 9, 10, tzinfo=UTC)


class Source:
    def __init__(self, last=8):
        self.last = {code: last for code in savings.CODES}
        self.values = {savings.CDI: "0.80", savings.SAVINGS_OLD: "0.55", savings.SAVINGS_NEW: "0.50"}

    def fetch(self, code, start, end):
        months = [(y, m) for y in range(2005, 2013) for m in range(1, 13)]
        return [{"data": f"01/{m:02d}/{y}", "valor": self.values[code]} for y, m in months
                if (start.year, start.month) <= (y, m) <= (2012, self.last[code])]


def test_published_history_matches_official_calculator():
    data = savings.load_savings(Path(__file__).resolve().parents[1])
    assert data["dates"][0] == "2005-01-01" and data["dates"][-1] >= "2026-11-01"

    def factor(code, first):
        months = data["dates"][data["dates"].index(first):]
        out = 1.0
        for month, value in zip(months, data["series"][code], strict=True):
            if "2015-01-01" <= month <= "2026-11-01":
                out *= 1 + value / 100
        return out

    # Calculadora do Cidadão, de 01/01/2015 a 01/12/2026.
    assert factor("196", "2012-06-01") == pytest.approx(2.07897070, abs=1e-7)
    assert factor("7828", "2005-01-01") == pytest.approx(2.30782590, abs=1e-7)
    assert factor("4391", "2005-01-01") == pytest.approx(3.11835599, rel=5e-5)


def test_collect_and_publish(tmp_path):
    data = savings.collect(Source(), NOW)
    assert data["dates"][-1] == "2012-08-01"
    assert len(data["series"]["4391"]) == 92 and len(data["series"]["196"]) == 3
    assert savings.publish(tmp_path, data)
    assert not savings.publish(tmp_path, data)
    with pytest.raises(ValueError, match="anterior"):
        savings.publish(tmp_path, savings.collect(Source(7), NOW))


@pytest.mark.parametrize("code,value,match", [
    (savings.CDI, "3.5", "fora do intervalo"), (savings.CDI, "-0.1", "inválido"), (savings.CDI, "NaN", "inválido"),
    (savings.SAVINGS_NEW, "0.60", "incompatíveis"),
])
def test_rejects_invalid_rates(code, value, match):
    source = Source()
    source.values[code] = value
    with pytest.raises(ValueError, match=match):
        savings.collect(source, NOW)


@pytest.mark.parametrize("code", savings.CODES)
def test_partial_release_waits(code):
    source = Source()
    source.last[code] = 7
    with pytest.raises(ValueError, match="divergente"):
        savings.collect(source, NOW)


@pytest.mark.parametrize("change", [
    lambda d: d["codes"].update(cdi=12), lambda d: d["series"].pop("196"), lambda d: d["series"]["196"].pop(),
    lambda d: d.update(new_start="2012-05-01"), lambda d: d["dates"].pop(0),
])
def test_rejects_changed_catalog(change):
    data = savings.collect(Source(), NOW)
    change(data)
    with pytest.raises(ValueError):
        savings.validate(data)


@pytest.mark.parametrize("error,code", [(TransientAPIError("fora"), 75), (ValueError("ruim"), 1)])
def test_failure_preserves_published_file(tmp_path, monkeypatch, capsys, error, code):
    def fail(*_):
        raise error

    monkeypatch.setattr(update, "ROOT", tmp_path)
    monkeypatch.setattr(update, "collect", fail)
    assert update.main() == code
    assert "Coleta preservada" in capsys.readouterr().err
    assert not (tmp_path / savings.FILE).exists()
