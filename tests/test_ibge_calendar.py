from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace

import pytest
import requests

from observatorio import ibge_calendar as cal
from scripts import update_ibge_calendar as update

NOW = datetime(2026, 12, 24, 15, tzinfo=UTC)


def item(n, product, day, year, month, end=(0, 0)):
    return {"id": n, "produto_id": product, "data_divulgacao": f"{day} 12:00:00", "ano_referencia_inicio": year,
            "mes_referencia_inicio": month, "ano_referencia_fim": end[0], "mes_referencia_fim": end[1]}


def items():
    monthly = [p for p, (_, months) in cal.PRODUCTS.items() if months == 1]
    return [*(item(n, p, "12/01/2027", 2026, 12) for n, p in enumerate(monthly)),
            item(90, 9300, "02/03/2027", 2026, 10, (2026, 12)), item(91, 99999, "14/01/2027", 2027, 0)]


class Session:
    def __init__(self, found, pages=1, count=None):
        self.found, self.pages, self.count, self.params = found, pages, count, []

    def get(self, url, params, timeout):
        self.params.append(params)
        body = {"items": self.found[params["page"] - 1::self.pages], "totalPages": self.pages,
                "count": len(self.found) if self.count is None else self.count}
        return SimpleNamespace(raise_for_status=lambda: None, json=lambda: body)


def test_agenda_fits_one_page_because_ties_shuffle_between_pages():
    # Em 31/12/2026, com 209 eventos e páginas de 100, a PNAD de 13/05/2027 veio duas vezes e o Comércio sumiu.
    class Shuffled(Session):
        def get(self, url, params, timeout):
            size, page, found = params["qtd"], params["page"], self.found + self.found[-1:] * 200
            many = [dict(e, id=n) for n, e in enumerate(found)]
            if page > 1:
                many[size - 1], many[size] = many[size], many[size - 1]
            body = {"items": many[(page - 1) * size:page * size], "totalPages": -(-len(many) // size), "count": len(many)}
            return SimpleNamespace(raise_for_status=lambda: None, json=lambda: body)

    assert len(cal.collect(Shuffled(items()), NOW)["events"]) == 7


@pytest.mark.parametrize("pages", [1, 3])
def test_collect_reads_every_page_and_keeps_followed_surveys(pages):
    session = Session(items(), pages)
    data = cal.collect(session, NOW)
    assert len(session.params) == pages
    assert session.params[0]["de"] == "11-01-2026" and session.params[0]["ate"] == "01-01-2028"
    assert ["2027-01-12", "ipca", "2026-12-01"] in data["events"]
    assert data["events"][-1] == ["2027-03-02", "gdp", "2026-10-01"] and len(data["events"]) == 7


@pytest.mark.parametrize("found,count,match", [
    (items(), 50, "incompleta"), (items()[1:], None, "ausentes"), ([], None, "sem datas"),
    ([*items(), item(92, 9256, "12/01/2027", 2027, 2)], None, "fora do esperado"),
    ([*items(), item(92, 9256, "12/01/2027", 2025, 12)], None, "fora do esperado"),
    ([*items(), item(92, 9300, "02/03/2027", 2026, 10, (2026, 11))], None, "Trimestre inesperado"),
    ([*items(), item(92, 9300, "02/03/2027", 2026, 9, (2026, 11))], None, "Trimestre inválido"),
])
def test_rejects_incomplete_or_inconsistent_agenda(found, count, match):
    with pytest.raises(ValueError, match=match):
        cal.collect(Session(found, count=count), NOW)


def test_publish_only_when_dates_change(tmp_path):
    data = cal.collect(Session(items()), NOW)
    assert cal.publish(tmp_path, data)
    assert not cal.publish(tmp_path, {**data, "collected_at": "2026-12-25T00:00:00+00:00"})
    moved = {**data, "events": sorted([*data["events"][1:], ["2027-01-13", *data["events"][0][1:]]])}
    assert cal.publish(tmp_path, moved)
    with pytest.raises(ValueError, match="anterior"):
        cal.publish(tmp_path, {**data, "collected_at": "2026-12-23T00:00:00+00:00"})


def test_published_agenda():
    data = cal.load_ibge_calendar(Path(__file__).resolve().parents[1])
    assert {event[1] for event in data["events"]} >= cal.MONTHLY


@pytest.mark.parametrize("error,code", [(requests.HTTPError("403"), 75), (ValueError("ruim"), 1), (KeyError("items"), 1)])
def test_failure_preserves_published_file(tmp_path, monkeypatch, capsys, error, code):
    def fail(*_):
        raise error

    monkeypatch.setattr(update, "ROOT", tmp_path)
    monkeypatch.setattr(update, "collect", fail)
    assert update.main() == code
    assert "Coleta preservada" in capsys.readouterr().err
    assert not (tmp_path / cal.FILE).exists()
