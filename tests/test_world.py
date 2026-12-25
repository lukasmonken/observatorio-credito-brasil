import copy
import re
from datetime import UTC, datetime
from pathlib import Path

import pytest
import requests

from observatorio import world
from scripts import update_world as update

NOW = datetime(2003, 6, 10, tzinfo=UTC)


class Session:
    """Imita a resposta do Banco Mundial, com `change` para estragar um indicador."""

    def __init__(self, change=lambda indicator, header, rows: None):
        self.change = change

    def get(self, url, params, timeout):
        indicator = re.search(r"/indicator/(.+)$", url)[1]
        rows = [{"countryiso3code": code, "date": str(year), "indicator": {"id": indicator},
                 "value": None if year == 2003 or (indicator, code) == ("FB.AST.NPER.ZS", "EMU") else 500.0 if "PCAP" in indicator else 5.0}
                for code in world.CODES for year in range(2000, 2004)]
        header = {"pages": 1, "total": len(rows)}
        self.change(indicator, header, rows)
        return type("Response", (), {"raise_for_status": lambda _: None, "json": lambda _: [header, rows]})()


def test_published_history():
    data = world.load_world(Path(__file__).resolve().parents[1])
    assert data["years"][0] == 2000 and data["years"][-1] >= 2025
    assert len(data["countries"]) == 21


def test_collect_drops_empty_final_year_and_publishes(tmp_path):
    data = world.collect(Session(), NOW)
    assert data["years"] == [2000, 2001, 2002]
    assert world.publish(tmp_path, data)
    assert not world.publish(tmp_path, data)


def test_rejects_incomplete_or_mixed_response():
    def pages(_, header, rows):
        header["pages"] = 2

    def total(_, header, rows):
        rows.pop()

    def repeated(_, header, rows):
        rows[1] = rows[0]

    def other(_, header, rows):
        rows[0]["indicator"] = {"id": "OUTRO"}

    for change, match in ((pages, "incompleta"), (total, "incompleta"), (repeated, "repetida"), (other, "inesperada")):
        with pytest.raises(ValueError, match=match):
            world.collect(Session(change), NOW)


@pytest.mark.parametrize("key,code,values,match", [
    ("inflation", "ARG", [None] * 3, "vazio"), ("gdp", "USA", [1.0, 2.0], "incompleto"),
    ("unemployment", "ZAF", [5.0, 101.0, 5.0], "Valor inválido"), ("credit", "BRA", [None] * 3, "vazio"),
])
def test_rejects_bad_series(key, code, values, match):
    data = world.collect(Session(), NOW)
    data["series"][key][code] = values
    with pytest.raises(ValueError, match=match):
        world.validate(data)


def test_requires_recent_brazil():
    data = copy.deepcopy(world.load_world(Path(__file__).resolve().parents[1]))
    data["series"]["default"]["BRA"][-4:] = [None] * 4
    with pytest.raises(ValueError, match="Brasil sem dado recente"):
        world.validate(data)


def test_refuses_to_lose_history(tmp_path):
    data = world.collect(Session(), NOW)
    world.publish(tmp_path, data)
    fewer = copy.deepcopy(data)
    for code in world.CODES:
        fewer["series"]["gdp"][code][0] = None
    with pytest.raises(ValueError, match="menos dados"):
        world.publish(tmp_path, fewer)
    assert world.load_world(tmp_path) == data


@pytest.mark.parametrize("error,code", [(requests.ConnectionError("fora"), 75), (ValueError("ruim"), 1)])
def test_failure_preserves_published_file(tmp_path, monkeypatch, capsys, error, code):
    def fail(*_):
        raise error

    monkeypatch.setattr(update, "ROOT", tmp_path)
    monkeypatch.setattr(update, "collect", fail)
    assert update.main() == code
    assert "Coleta preservada" in capsys.readouterr().err
    assert not (tmp_path / world.FILE).exists()
