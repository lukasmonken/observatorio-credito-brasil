import copy
from datetime import UTC, datetime
from pathlib import Path

import pytest
import requests

from observatorio import state_retail as retail
from observatorio.state_gdp import STATES
from scripts import update_state_retail as update

CODES = {"BR": 1} | {sigla: code for code, (sigla, _) in STATES.items()}


@pytest.fixture(scope="module")
def published():
    return retail.load_state_retail(Path(__file__).resolve().parents[1])


def test_published_history_has_every_state(published):
    assert published["dates"][0] == "2000-01-01" and published["dates"][-1] >= "2026-10-01"
    assert len(published["places"]) == 28
    # Base da pesquisa: a média de 2022 vale 100.
    year = [i for i, d in enumerate(published["dates"]) if d.startswith("2022")]
    for values in published["series"]["volume"].values():
        assert sum(values[i] for i in year) / 12 == pytest.approx(100, abs=0.01)


def source(published, shift=0.0, drop=None):
    """Respostas do IBGE refeitas a partir da base publicada."""
    keys = {(retail.INDEX, retail.VOLUME): "volume", (retail.INDEX, retail.REVENUE): "revenue", (retail.ADJUSTED, retail.VOLUME): "adjusted"}

    def fetch(_session, table, variable, levels, classification, categories):
        assert (table, levels, classification) == (8880, ("N1", "N3"), 11046)
        category, = categories
        out = {}
        for sigla, code in CODES.items():
            if variable == retail.TWELVE:
                volume = published["series"]["volume"][sigla]
                values = [None if i < 23 else round(retail.twelve(volume, i), 1) + shift for i in range(len(volume))]
            else:
                values = published["series"][keys[variable, category]][sigla]
            months = {d[:4] + d[5:7]: v for d, v in zip(published["dates"], values, strict=True)}
            if sigla == drop:
                months.popitem()
            out["N1" if code == 1 else "N3", code, category] = (sigla, months)
        return out
    return fetch


def test_collect_and_publish(tmp_path, monkeypatch, published):
    monkeypatch.setattr(retail, "fetch", source(published))
    data = retail.collect(None, datetime(2027, 1, 20, tzinfo=UTC))
    assert data["series"] == published["series"] and data["dates"] == published["dates"]
    assert retail.publish(tmp_path, data)
    assert not retail.publish(tmp_path, data)


@pytest.mark.parametrize("change,match", [({"shift": 0.2}, "diferente da publicada"), ({"drop": "SP"}, "divergentes")])
def test_collect_rejects_disagreement_with_the_source(monkeypatch, published, change, match):
    monkeypatch.setattr(retail, "fetch", source(published, **change))
    with pytest.raises(ValueError, match=match):
        retail.collect(None)


@pytest.mark.parametrize("change,match", [
    (lambda d: d.update(table=1), "Identificação"), (lambda d: d["dates"].pop(3), "fora de ordem"),
    (lambda d: d["places"].pop(), "territorial"), (lambda d: d["series"].pop("revenue"), "Medidas"),
    (lambda d: d["series"]["volume"].pop("SP"), "territorial"), (lambda d: d["series"]["volume"]["SP"].pop(), "inválido"),
    (lambda d: d["series"]["adjusted"]["SP"].__setitem__(0, 0.0), "inválido"),
    (lambda d: d["series"]["volume"]["BR"].__setitem__(-1, 1900.0), "incompatível"),
])
def test_rejects_inconsistent_data(published, change, match):
    data = copy.deepcopy(published)
    change(data)
    with pytest.raises(ValueError, match=match):
        retail.validate(data)


@pytest.mark.parametrize("error,code", [(requests.ConnectionError("fora"), 75), (ValueError("ruim"), 1)])
def test_failure_preserves_published_file(tmp_path, monkeypatch, capsys, error, code):
    def fail(*_):
        raise error

    monkeypatch.setattr(update, "ROOT", tmp_path)
    monkeypatch.setattr(update, "collect", fail)
    assert update.main() == code
    assert "Coleta preservada" in capsys.readouterr().err
