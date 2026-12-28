import copy
from datetime import UTC, datetime
from pathlib import Path

import pytest
import requests

from observatorio import state_gdp as gdp
from scripts import update_state_gdp as update


@pytest.fixture(scope="module")
def published():
    return gdp.load_state_gdp(Path(__file__).resolve().parents[1])


def test_published_values_match_ibge(published):
    # Valores da consulta ao IBGE em 28/12/2026. O PIB do Brasil vem das Contas Nacionais.
    i, years = published["years"].index(2021), published["years"]
    assert years[0] == 2014 and years[-1] >= 2024 and published["sector_years"][0] == 2022
    assert abs(sum(v[i] for v in published["gdp"].values()) - 9012142) < 15
    assert len(published["places"]) == 27


class Session:
    """Reproduz a resposta do IBGE a partir da base publicada, com alterações pontuais."""

    def __init__(self, data, change=None):
        codes = {sigla: code for code, (sigla, _) in gdp.STATES.items()}
        tables = {gdp.GDP: (data["gdp"], data["years"]), gdp.PER_CAPITA: (data["per_capita"], data["years"]),
                  **{item: (data["sectors"][key], data["sector_years"]) for key, item in gdp.SECTORS.items()}}
        self.found = {item: {codes[s]: {str(y): str(v) for y, v in zip(span, values, strict=True)} for s, values in rows.items()}
                      for item, (rows, span) in tables.items()}
        self.found[gdp.ADDED] = {code: {str(y): str(sum(data["sectors"][k][s][j] for k in gdp.SECTORS))
                                        for j, y in enumerate(data["sector_years"])} for s, code in codes.items()}
        if change:
            change(self.found)

    def get(self, *_, **__):
        return self

    def raise_for_status(self):
        pass

    def json(self):
        return [{"id": item, "res": [{"localidade": str(code), "res": values} for code, values in rows.items()]}
                for item, rows in self.found.items()]


@pytest.fixture
def national(monkeypatch, published):
    values = {str(y): float(sum(v[i] for v in published["gdp"].values())) for i, y in enumerate(published["years"])}
    monkeypatch.setattr(gdp, "fetch", lambda *_: {("N1", 1): ("Brasil", values)})
    return values


def test_collect_and_publish(tmp_path, published, national):
    data = gdp.collect(Session(published), datetime(2027, 1, 5, tzinfo=UTC))
    assert {**data, "collected_at": 0} == {**published, "collected_at": 0}
    assert gdp.publish(tmp_path, data)
    assert not gdp.publish(tmp_path, data)
    revised = copy.deepcopy(data)
    revised["gdp"]["SP"][0] += 1
    assert gdp.publish(tmp_path, revised)
    national.pop(str(published["years"][-1]))
    with pytest.raises(ValueError, match="menos dados"):
        gdp.publish(tmp_path, gdp.collect(Session(published)))


def test_incomplete_new_year_waits(published, national):
    year = str(published["years"][-1] + 1)

    def partial(found):
        for code in list(found[gdp.GDP])[:26]:
            found[gdp.GDP][code][year] = "100000"
            found[gdp.PER_CAPITA][code][year] = None

    national[year] = 1.0
    assert gdp.collect(Session(published, partial))["years"] == published["years"]


@pytest.mark.parametrize("change,match", [
    (lambda f: f[gdp.GDP][35].update({"2020": "9000000"}), "difere do PIB do Brasil em 2020"),
    (lambda f: f[gdp.ADDED][35].update({"2023": "1"}), "Soma das atividades difere"),
    (lambda f: f[gdp.GDP].pop(35), "incompleta"),
    (lambda f: f.pop(gdp.PER_CAPITA), "incompleta"),
    (lambda f: f[gdp.GDP][12].update({"2018": "..."}), "fora de ordem"),
])
def test_collect_rejects_inconsistent_source(published, national, change, match):
    with pytest.raises(ValueError, match=match):
        gdp.collect(Session(published, change))


@pytest.mark.parametrize("change,match", [
    (lambda d: d.update(survey=1), "Identificação"), (lambda d: d["years"].pop(3), "fora de ordem"),
    (lambda d: d["places"].pop(), "territorial"), (lambda d: d["sectors"].pop("trade"), "Atividades incompletas"),
    (lambda d: d["gdp"]["SP"].pop(), "inválido"), (lambda d: d["per_capita"]["SP"].__setitem__(0, 12), "inválido"),
    (lambda d: d["sectors"]["mining"]["SP"].__setitem__(0, -900000), "negativa"),
    (lambda d: d["sectors"]["mining"]["SP"].__setitem__(0, 5000000), "incompatíveis"),
])
def test_rejects_inconsistent_data(published, change, match):
    data = copy.deepcopy(published)
    change(data)
    with pytest.raises(ValueError, match=match):
        gdp.validate(data)


@pytest.mark.parametrize("error,code", [(requests.ConnectionError("fora"), 75), (ValueError("ruim"), 1)])
def test_failure_preserves_published_file(tmp_path, monkeypatch, capsys, error, code):
    def fail(*_):
        raise error

    monkeypatch.setattr(update, "ROOT", tmp_path)
    monkeypatch.setattr(update, "collect", fail)
    assert update.main() == code
    assert "Coleta preservada" in capsys.readouterr().err
    assert not (tmp_path / gdp.FILE).exists()
