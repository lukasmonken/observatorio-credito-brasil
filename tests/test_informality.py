import copy
from datetime import UTC, datetime
from pathlib import Path

import pytest
import requests

from observatorio import informality as inf
from scripts import update_informality as update

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module")
def published():
    return inf.load_informality(ROOT)


def broken(data, change):
    data = copy.deepcopy(data)
    change(data)
    return data


def test_published_file_covers_brazil_and_states(published):
    assert published["dates"][0] == "2012-03-01" and published["quarters"][0] == "2015-4"
    assert len(published["series"]["places"]) == 33
    gaps = [d for d, v in zip(published["dates"], published["series"]["rates"]["underuse"], strict=True) if v is None]
    assert gaps == ["2015-10-01", "2015-11-01"]


@pytest.mark.parametrize("change,match", [
    (lambda d: d["series"]["rates"]["underuse"].__setitem__(-1, None), "Valor inválido"),
    (lambda d: d["series"]["rates"]["underuse"].__setitem__(-1, 30.0), "não conferem"),
    (lambda d: d["series"]["people"]["informality"].__setitem__(-1, 1e9), "Valor inválido"),
    (lambda d: d["series"]["rates"]["informality"].__setitem__(0, 38.0), "inesperada"),
    (lambda d: d["dates"].pop(5), "fora de ordem"),
    (lambda d: d["quarters"].__setitem__(-1, "2099-1"), "fora de ordem"),
    (lambda d: d["series"]["places"].pop(), "territorial"),
    (lambda d: d["series"]["places"][0]["underuse"].__setitem__(0, 101), "Valor inválido"),
    (lambda d: d["series"]["bases"]["discouraged"].pop(), "incompleto"),
])
def test_rejects_inconsistent_data(published, change, match):
    with pytest.raises(ValueError, match=match):
        inf.validate(broken(published, change))


def test_publish_ignores_same_data_and_blocks_regression(tmp_path, published):
    assert inf.publish(tmp_path, published)
    before = (tmp_path / inf.FILE).read_bytes()
    assert not inf.publish(tmp_path, {**published, "collected_at": "2099-01-01T00:00:00+00:00"})

    def shorten(data):
        data["dates"].pop()
        for part in ("rates", "people", "bases"):
            for values in data["series"][part].values():
                values.pop()

    def shorten_states(data):
        data["quarters"].pop()
        for place in data["series"]["places"]:
            for key in inf.MEASURES:
                place[key].pop()

    for change in (shorten, shorten_states):
        with pytest.raises(ValueError, match="anterior"):
            inf.publish(tmp_path, broken(published, change))
    assert (tmp_path / inf.FILE).read_bytes() == before


AGGREGATED = [{"id": "4090", "resultados": [{
    "classificacoes": [{"id": "1350", "categoria": {"57303": "Informais"}}],
    "series": [{"localidade": {"id": "1", "nivel": {"id": "N1"}, "nome": "Brasil"},
                "serie": {"201511": "...", "201512": "38"}}]}]}]
HEADER = {"NC": "Nível Territorial (Código)"}
CELLS = [{"NC": "1", "D1C": "1", "D1N": "Brasil", "D2C": "4090", "D3C": p, "D4C": "57303", "V": v}
         for p, v in (("201511", "..."), ("201512", "38"))]


class Response:
    def __init__(self, status, payload=None):
        self.status_code, self.payload = status, payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(str(self.status_code), response=self)

    def json(self):
        return self.payload


class Session:
    def __init__(self, *responses):
        self.responses, self.urls = list(responses), []

    def get(self, url, **_):
        self.urls.append(url)
        result = self.responses.pop(0)
        if isinstance(result, Exception):
            raise result
        return result

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return None


@pytest.mark.parametrize("first", [Response(403), Response(503), requests.ConnectionError("fora do ar")])
def test_second_official_api_returns_the_same_data(first):
    expected = {("N1", 1, 57303): ("Brasil", {"201511": None, "201512": 38.0})}
    ask = (8501, 4090, ("N1",), 1350, (57303,))
    assert inf.fetch(Session(Response(200, AGGREGATED)), *ask) == expected
    session = Session(first, Response(200, [HEADER, *CELLS]))
    assert inf.fetch(session, *ask) == expected
    assert session.urls[1] == "https://apisidra.ibge.gov.br/values/t/8501/n1/all/v/4090/p/all/c1350/57303"


def test_unexpected_variable_or_repeated_cell_is_rejected():
    with pytest.raises(ValueError, match="Variável"):
        inf.fetch(Session(Response(200, AGGREGATED)), 8501, 1641)
    with pytest.raises(ValueError, match="repetido"):
        inf.fetch(Session(Response(403), Response(200, [HEADER, CELLS[0], CELLS[0]])), 8501, 4090)
    with pytest.raises(requests.HTTPError):
        inf.fetch(Session(Response(404)), 8501, 4090)


def test_tables_released_at_different_times_wait(monkeypatch, published):
    monthly = {"202609": 10.0, "202610": 10.0}

    def fetch(_, table, variable, levels=("N1",), classification=None, categories=()):
        values = dict(monthly)
        if table == 6807:
            values.pop("202610")
        return {("N1", 1, *([c] if c else [])): ("Brasil", values) for c in (categories or (None,))}
    monkeypatch.setattr(inf, "fetch", fetch)
    with pytest.raises(ValueError, match="Mês final divergente"):
        inf.collect(None, datetime(2026, 12, 1, tzinfo=UTC))


def test_source_failure_keeps_previous_file(tmp_path, monkeypatch, published):
    monkeypatch.setattr(update, "ROOT", tmp_path)
    inf.publish(tmp_path, published)
    before = (tmp_path / inf.FILE).read_bytes()
    monkeypatch.setattr(update, "open_session", lambda: Session(Response(403), Response(403)))
    assert update.main() == 75
    assert (tmp_path / inf.FILE).read_bytes() == before
