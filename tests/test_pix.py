import copy
import json
from copy import deepcopy
from datetime import UTC, datetime
from pathlib import Path

import pytest
import requests

from observatorio import pix
from scripts import update_pix as update

NOW = datetime(2021, 5, 10, tzinfo=UTC)
MONTHS = ["202011", "202012", "202101", "202102", "202103", "202104", "202105"]


@pytest.fixture(scope="module")
def published():
    return pix.load_pix(Path(__file__).resolve().parents[1])


def test_published_values(published):
    # Valores conferidos na resposta do Banco Central em 28/12/2026. A fonte pode revisar meses recentes.
    i = published["dates"].index("2022-12-01")
    assert published["dates"][0] == "2020-11-01" and published["dates"][-1] >= "2026-11-01"
    assert abs(published["country"]["quantity"][i] / 2872200 - 1) < 0.01
    assert published["fraud"]["dates"][0] == "2022-01-01"


@pytest.mark.parametrize("part,side", [("fraud", 0), ("fraud", -1), ("quarters", 0), ("quarters", -1)])
def test_shorter_history_never_replaces_the_published_one(tmp_path, published, part, side):
    assert pix.publish(tmp_path, published)
    before = (tmp_path / pix.FILE).read_bytes()
    changed = deepcopy(published)
    if part == "fraud":
        tables = [changed["fraud"]]
    else:
        tables = [changed, *changed["methods"].values()]
    for table in tables:
        for rows in table.values():
            if isinstance(rows, list) and rows is not changed["dates"] and rows is not changed["places"]:
                del rows[side]
    pix.validate(changed)
    with pytest.raises(ValueError, match="anterior"):
        pix.publish(tmp_path, changed)
    assert (tmp_path / pix.FILE).read_bytes() == before


class Source:
    """Responde como o Banco Central, com sete meses pequenos. Maio de 2021 está incompleto."""

    def __init__(self, change=None):
        codes = list(pix.STATES)
        self.towns = [{"AnoMes": m, "Municipio_Ibge": str(n), "Estado_Ibge": str(codes[n % 27]),
                       **{c: "10" for c in pix.FIELDS.values()}, "VL_PagadorPF": "2000,5", "VL_PagadorPJ": "2000,5"} for m in MONTHS for n in range(5401)]
        self.towns += [{**self.towns[0], "AnoMes": m, "Municipio_Ibge": "null", "Estado_Ibge": "null"} for m in MONTHS]
        self.monthly = [{"AnoMes": m, "quantidadePix": 120.0, "valorPix": 24.0} for m in ["202010", *MONTHS]]
        self.monthly[0].update(quantidadePix=0.0, valorPix=0.0)
        self.quarterly = [{"datatrimestre": d, **{f"{k}{n}": 360.0 for k in ("quantidade", "valor") for n in pix.MEANS.values()}} for d in ("2020-12-31", "2021-03-31")]
        self.fraud = [{"AnoMes": 202103, "Qtdecontestacoesaceitas": 5, "Qtdecontestacoesaceitasacada100mil": 4.1, "ValorPixcontestadosaceitos": 200.0,
                       "ValorPixdevolvidosintegralmente": 10.0, "ValorPixdevolvidosparcialmente": 10.0, "PercentualdeDevolucao": 10.0}]
        if change:
            change(self)

    def __call__(self, _, url):
        for name, rows in (("Mensal", self.monthly), ("Trimestral", self.quarterly), ("Fraudes", self.fraud)):
            if name in url:
                return json.dumps({"value": rows}).encode()
        year = url.split("@DataBase='")[1][:4]
        lines = [",".join(self.towns[0]), *(",".join(f'"{v}"' for v in t.values()) for t in self.towns if t["AnoMes"].startswith(year))]
        return "\n".join(lines).encode()


@pytest.fixture
def serve(monkeypatch):
    return lambda change=None: monkeypatch.setattr(pix, "_get", Source(change))


def test_collect_and_publish(tmp_path, serve):
    serve()
    data = pix.collect(None, NOW)
    # O mês corrente fica fora, e o mês anterior ao Pix também.
    assert data["dates"] == [f"{m[:4]}-{m[4:]}-01" for m in MONTHS[:-1]]
    assert sum(data["states"][s]["sent_people"][0] for s in pix.IDS) == 54010
    # O registro sem município conta na cobertura, e não em um estado.
    assert data["coverage"]["quantity"][0] == round(2 * 54020 / 120000, 4)
    assert data["quarters"] == ["2020-10-01", "2021-01-01"] and data["fraud"]["returned"] == [10.0]
    assert pix.publish(tmp_path, data)
    assert not pix.publish(tmp_path, {**data, "collected_at": datetime(2021, 5, 11, tzinfo=UTC).isoformat()})
    with pytest.raises(ValueError, match="anterior"):
        serve(lambda s: s.monthly.pop(-2))
        pix.publish(tmp_path, pix.collect(None, datetime(2021, 4, 30, tzinfo=UTC)))


@pytest.mark.parametrize("change,match", [
    (lambda s: s.towns.append(s.towns[0]), "repetido"),
    (lambda s: s.towns.__delitem__(slice(0, 40)), "Municípios ausentes"),
    (lambda s: s.monthly.pop(3), "Meses ausentes"),
    (lambda s: s.monthly.append(s.monthly[3]), "Período repetido"),
    (lambda s: s.monthly[2].update(quantidadePix=300.0), "incompatível com o total"),
    (lambda s: s.monthly[2].update(quantidadePix=100.0), "incompatível com o total"),
    (lambda s: s.quarterly[1].update(quantidadePix=400.0), "Trimestre incompatível"),
    (lambda s: s.fraud[0].update(PercentualdeDevolucao=50.0), "não confere"),
    (lambda s: s.fraud.clear(), "vazia"),
])
def test_rejects_inconsistent_source(serve, change, match):
    serve(change)
    with pytest.raises(ValueError, match=match):
        pix.collect(None, NOW)


def test_unknown_state_stops_collection(serve):
    serve(lambda s: s.towns[0].update(Estado_Ibge="99"))
    with pytest.raises(KeyError):
        pix.collect(None, NOW)


def test_validate_rejects_missing_state(published):
    data = copy.deepcopy(published)
    del data["states"]["SP"]
    with pytest.raises(ValueError, match="Cobertura"):
        pix.validate(data)


@pytest.mark.parametrize("error,code", [(requests.ConnectionError("fora"), 75), (ValueError("ruim"), 1)])
def test_failure_preserves_published_file(tmp_path, monkeypatch, capsys, error, code):
    def fail(*_):
        raise error

    monkeypatch.setattr(update, "ROOT", tmp_path)
    monkeypatch.setattr(update, "collect", fail)
    assert update.main() == code
    assert "Coleta preservada" in capsys.readouterr().err
    assert not (tmp_path / pix.FILE).exists()
