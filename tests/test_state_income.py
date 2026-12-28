import copy
from datetime import UTC, datetime
from pathlib import Path

import pytest
import requests

from observatorio import state_income as income
from scripts import update_state_income as update


@pytest.fixture(scope="module")
def published():
    return income.load_state_income(Path(__file__).resolve().parents[1])


def test_published_history_has_every_state(published):
    assert published["dates"][0] == "2012-1" and published["dates"][-1] >= "2026-3"
    assert len(published["places"]) == 28
    assert published["series"]["53"][-1] > published["series"]["1"][-1] > published["series"]["21"][-1]


def rows(published, **changes):
    return {("N1" if p["code"] == 1 else "N3", p["code"]): (p["name"], {
        q.replace("-", "0"): float(v) for q, v in zip(published["dates"], published["series"][str(p["code"])], strict=True)
    } | changes.get(f"c{p['code']}", {})) for p in published["places"]}


def test_collect_and_publish(tmp_path, monkeypatch, published):
    monkeypatch.setattr(income, "fetch", lambda *_: rows(published))
    data = income.collect(None, datetime(2027, 1, 5, tzinfo=UTC))
    assert data["series"] == published["series"] and data["places"] == published["places"]
    assert income.publish(tmp_path, data)
    assert not income.publish(tmp_path, data)
    monkeypatch.setattr(income, "fetch", lambda *_: rows(published, c35={"201203": None}))
    with pytest.raises(ValueError, match="divergentes"):
        income.collect(None)


@pytest.mark.parametrize("change,match", [
    (lambda d: d.update(table=1), "Identificação"), (lambda d: d["dates"].pop(3), "fora de ordem"),
    (lambda d: d["places"].pop(), "territorial"), (lambda d: d["series"]["35"].pop(), "inválido"),
    (lambda d: d["series"]["35"].__setitem__(0, 12), "inválido"), (lambda d: d["series"]["1"].__setitem__(0, 49000), "incompatível"),
])
def test_rejects_inconsistent_data(published, change, match):
    data = copy.deepcopy(published)
    change(data)
    with pytest.raises(ValueError, match=match):
        income.validate(data)


@pytest.mark.parametrize("error,code", [(requests.ConnectionError("fora"), 75), (ValueError("ruim"), 1)])
def test_failure_preserves_published_file(tmp_path, monkeypatch, capsys, error, code):
    def fail(*_):
        raise error

    monkeypatch.setattr(update, "ROOT", tmp_path)
    monkeypatch.setattr(update, "collect", fail)
    assert update.main() == code
    assert "Coleta preservada" in capsys.readouterr().err
    assert not (tmp_path / income.FILE).exists()
