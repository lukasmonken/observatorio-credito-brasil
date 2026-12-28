from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest

from observatorio import exchange_rates as fx
from observatorio.client import TransientAPIError
from scripts import update_exchange_rates as update

NOW = datetime(1999, 6, 1, 18, tzinfo=UTC)
CODES = list(fx.CODES.values())


class Source:
    """Um valor por dia útil, até `last`. `missing` tira dias de uma moeda e `changes` troca valores."""

    def __init__(self, last="1999-06-01", missing=(), changes=None):
        self.last, self.missing, self.changes, self.calls = last, set(missing), changes or {}, []

    def fetch(self, code, start, end):
        self.calls.append((code, start))
        days = [start + timedelta(days=i) for i in range((end - start).days + 1)]
        return [{"data": day.strftime("%d/%m/%Y"), "valor": self.changes.get((code, day.isoformat()), f"{1 + CODES.index(code) / 10:.4f}")}
                for day in days if day.weekday() < 5 and day.isoformat() <= self.last and (code, day.isoformat()) not in self.missing]


def test_published_history_has_known_values():
    data = fx.load_exchange_rates(Path(__file__).resolve().parents[1])
    i = data["dates"].index("2025-12-31")
    rates = {key: data["series"][str(code)][i] for key, code in fx.CODES.items()}
    assert (rates["USD"], rates["EUR"], rates["JPY"]) == (5.5024, 6.4692, 0.03514)


def test_second_collection_reads_only_recent_days(tmp_path):
    first = fx.collect(Source("1999-05-28"), NOW)
    assert fx.publish(tmp_path, first)
    source = Source()
    second = fx.collect(source, NOW, first)
    assert {start for _, start in source.calls} == {date(1999, 5, 28) - fx.OVERLAP}
    assert second["dates"][-1] == "1999-06-01" and second == fx.collect(Source(), NOW)
    assert fx.publish(tmp_path, second) and not fx.publish(tmp_path, second)
    with pytest.raises(ValueError, match="anterior"):
        fx.publish(tmp_path, first)


def test_revision_in_the_source_downloads_everything_again():
    first, source = fx.collect(Source("1999-05-28"), NOW), Source(changes={(1, "1999-05-20"): "1.0100"})
    data = fx.collect(source, NOW, first)
    assert data["series"]["1"][data["dates"].index("1999-05-20")] == 1.01
    assert fx.START in {start for _, start in source.calls}


def test_day_without_every_currency_waits():
    data = fx.collect(Source(missing={(CODES[3], "1999-06-01"), (CODES[2], "1999-02-10")}), NOW)
    assert data["dates"][-1] == "1999-05-31" and "1999-02-10" not in data["dates"]


@pytest.mark.parametrize("source,match", [
    (Source(changes={(1, "1999-03-01"): "0"}), "inválida"), (Source(changes={(1, "1999-03-01"): "NaN"}), "inválida"),
    (Source(changes={(1, "1999-03-01"): "1.5000"}), "Variação"), (Source("1998-01-01"), "divergente"),
    (Source(missing={(1, f"1999-02-{day:02d}") for day in range(1, 27)}), "divergente"),
])
def test_rejects_wrong_values(source, match):
    with pytest.raises(ValueError, match=match):
        fx.collect(source, NOW)


@pytest.mark.parametrize("change", [
    lambda d: d["codes"].update(USD=2), lambda d: d["dates"].pop(3), lambda d: d["series"].update(x=[]), lambda d: d["series"]["1"].pop(),
    lambda d: d["dates"].__setitem__(4, "1999-01-09"),
])
def test_rejects_changed_catalog(change):
    data = {**fx.collect(Source(), NOW), "codes": dict(fx.CODES)}
    change(data)
    with pytest.raises(ValueError):
        fx.validate(data)


@pytest.mark.parametrize("error,code", [(TransientAPIError("fora"), 75), (ValueError("ruim"), 1)])
def test_failure_preserves_published_file(tmp_path, monkeypatch, capsys, error, code):
    def fail(*_):
        raise error

    monkeypatch.setattr(update, "ROOT", tmp_path)
    monkeypatch.setattr(update, "collect", fail)
    assert update.main() == code
    assert "Coleta preservada" in capsys.readouterr().err
    assert not (tmp_path / fx.FILE).exists()
