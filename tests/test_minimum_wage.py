from datetime import UTC, datetime
from pathlib import Path

import pytest

from observatorio import minimum_wage as wage
from observatorio.client import TransientAPIError
from scripts import update_minimum_wage as update

NOW = datetime(2001, 3, 1, 12, tzinfo=UTC)


class Source:
    def __init__(self, last=15, **changes):
        self.last, self.changes = last, {int(k[1:]): v for k, v in changes.items()}

    def fetch(self, code, start, end):
        assert (code, start, end.isoformat()) == (wage.CODE, wage.START, "2001-03-01")
        return [{"data": f"01/{i % 12 + 1:02d}/{2000 + i // 12}", "valor": self.changes.get(i, "151.00" if i < 12 else "180.00")}
                for i in range(self.last)]


def test_published_history_has_known_values():
    data = wage.load_minimum_wage(Path(__file__).resolve().parents[1])
    values = dict(zip(data["dates"], data["series"]["1619"], strict=True))
    assert [values[f"{y}-12-01"] for y in (2012, 2020, 2024, 2025, 2026)] == [622, 1045, 1412, 1518, 1621]


def test_current_month_is_accepted_and_publication_is_stable(tmp_path):
    data = wage.collect(Source(), NOW)
    assert data["dates"][-1] == "2001-03-01" and data["series"]["1619"][-1] == 180
    assert wage.publish(tmp_path, data)
    assert not wage.publish(tmp_path, data)
    with pytest.raises(ValueError, match="anterior"):
        wage.publish(tmp_path, wage.collect(Source(14), NOW))


@pytest.mark.parametrize("source,match", [
    (Source(16), "inválida"), (Source(m5="NaN"), "inválido"), (Source(m5="0"), "inválido"), (Source(m5="1510.00"), "Variação"),
    (Source(m14="150.00"), "Variação"), (Source(0), "ausente"),
])
def test_rejects_wrong_values(source, match):
    with pytest.raises(ValueError, match=match):
        wage.collect(source, NOW)


@pytest.mark.parametrize("change", [
    lambda d: d.update(code=1), lambda d: d["dates"].pop(3), lambda d: d["series"].update(x=[]), lambda d: d["series"]["1619"].pop(),
])
def test_rejects_changed_catalog(change):
    data = wage.collect(Source(), NOW)
    change(data)
    with pytest.raises(ValueError):
        wage.validate(data)


@pytest.mark.parametrize("error,code", [(TransientAPIError("fora"), 75), (ValueError("ruim"), 1)])
def test_failure_preserves_published_file(tmp_path, monkeypatch, capsys, error, code):
    def fail(*_):
        raise error

    monkeypatch.setattr(update, "ROOT", tmp_path)
    monkeypatch.setattr(update, "collect", fail)
    assert update.main() == code
    assert "Coleta preservada" in capsys.readouterr().err
    assert not (tmp_path / wage.FILE).exists()
