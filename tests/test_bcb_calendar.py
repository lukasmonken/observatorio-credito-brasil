from datetime import date
from types import SimpleNamespace
from urllib.parse import unquote

import pytest
import requests

from observatorio.bcb_calendar import _parse_calendar, fetch_calendar


AS_OF = date(2026, 12, 14)
CREDIT = "Estatísticas monetárias e de crédito"
IBC = "Índice de atividade econômica (IBC-Br)"
LOCAL = "DTSTART;TZID=America/Sao_Paulo:"


def _ics(name, *events):
    lines = ["BEGIN:VCALENDAR", f"X-WR-CALNAME:{name} | Banco Central do Brasil"]
    for event in events:
        lines.extend(["BEGIN:VEVENT", *event, "END:VEVENT"])
    return "\r\n".join([*lines, "END:VCALENDAR", ""]).encode("utf-8-sig")


def _event(day, *other_fields):
    return [f"SUMMARY:{CREDIT}", f"{LOCAL}{day}T083000", *other_fields]


def test_calendar_only_unambiguous_days_in_window():
    body = _ics(
        CREDIT,
        _event("20260529"),
        _event("20260625"),
        _event("20261126"),
        _event("20261127"),
        _event("20261226", "STATUS:CANCELLED"),
        _event("20261227", "STATUS:TENTATIVE"),
        _event("20261228"),
        _event("20261228"),
        ["SUMMARY:Outro evento", f"{LOCAL}20261229T083000"],
        _event("20271228"),
        _event("20280128"),
    )
    assert _parse_calendar(body, CREDIT, AS_OF) == {
        "2026-06": "2026-06-25",
        "2026-12": "2026-12-28",
        "2027-12": "2027-12-28",
    }


def test_calendar_utc_day_uses_sao_paulo_and_folds_long_lines():
    body = _ics(
        IBC,
        [
            "SUMMARY:Índice de Atividade Econômica do Banco\r\n  Central (IBC-Br)",
            "DTSTART:20270101T010000Z",
        ],
    )
    assert _parse_calendar(body, IBC, AS_OF) == {"2026-12": "2026-12-31"}


@pytest.mark.parametrize(
    "body",
    [
        b"<html>Indisponivel</html>",
        b"\xff",
        _ics(IBC, _event("20261228")),
        _ics(CREDIT, _event("20261301")),
        _ics(CREDIT, _event("20261228", f"{LOCAL}20261229T083000")),
        _ics(CREDIT, _event("20261228")).replace(b"END:VEVENT", b""),
        _ics(CREDIT, _event("20261228")).replace(
            b"America/Sao_Paulo", b"Europe/Lisbon"
        ),
    ],
)
def test_invalid_ics_rejected(body):
    with pytest.raises(ValueError):
        _parse_calendar(body, CREDIT, AS_OF)


def test_broken_agendas_do_not_block_other_groups(monkeypatch):
    def get(url, timeout):
        assert 0 < timeout <= 8
        assert "+" not in url
        name = unquote(url.split("?lista=")[1])
        if name == CREDIT:
            raise requests.Timeout()
        if name == "Estatísticas fiscais":
            raise requests.HTTPError()
        if name == "Estatísticas do setor externo":
            return SimpleNamespace(raise_for_status=lambda: None, content=b"invalid")
        assert name == IBC
        content = _ics(
            name,
            [
                "SUMMARY:Índice de Atividade Econômica do Banco Central (IBC-Br)",
                f"{LOCAL}20270118T090000",
            ],
        )
        return SimpleNamespace(raise_for_status=lambda: None, content=content)

    monkeypatch.setattr(requests, "get", get)
    assert fetch_calendar(AS_OF) == {"ibc": {"2027-01": "2027-01-18"}}
