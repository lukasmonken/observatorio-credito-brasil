"""Datas de divulgação por grupo nas agendas públicas do Banco Central."""

from datetime import date, datetime
import logging
import re
from urllib.parse import quote
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import requests

log = logging.getLogger(__name__)
_URL = "https://www.bcb.gov.br/api/exportarics/sitebcb/agendaics?lista="
_GROUPS = {
    "credit": "Estatísticas monetárias e de crédito",
    "fiscal": "Estatísticas fiscais",
    "external": "Estatísticas do setor externo",
    "ibc": "Índice de atividade econômica (IBC-Br)",
}


def _release_day(field: str) -> date:
    key, _, value = field.partition(":")
    if key == "DTSTART;TZID=America/Sao_Paulo" and re.fullmatch(r"\d{8}T\d{6}", value):
        return datetime.fromisoformat(value).date()
    if key == "DTSTART" and re.fullmatch(r"\d{8}T\d{6}Z", value):
        return (
            datetime.fromisoformat(value)
            .astimezone(ZoneInfo("America/Sao_Paulo"))
            .date()
        )
    raise ValueError("Data ou fuso inesperado na agenda do BCB")


def _parse_calendar(body: bytes, name: str, as_of: date) -> dict[str, str]:
    # O BCB identifica o grupo, mas não informa o mês de referência no ICS.
    text = (
        re.sub(r"\r?\n[ \t]", "", body.decode("utf-8-sig"))
        .replace("\r\n", "\n")
        .strip()
    )
    header, *events = text.removesuffix("\nEND:VCALENDAR").split("\nBEGIN:VEVENT\n")
    if (
        not header.startswith("BEGIN:VCALENDAR\n")
        or f"X-WR-CALNAME:{name} | Banco Central do Brasil" not in header.splitlines()
        or "METHOD:CANCEL" in header.splitlines()
        or not text.endswith("\nEND:VCALENDAR")
    ):
        raise ValueError("Agenda do BCB inválida ou de outro grupo")
    titles = {name}
    if name == _GROUPS["ibc"]:
        titles.add("Índice de Atividade Econômica do Banco Central (IBC-Br)")
    dates: dict[str, set[str]] = {}
    for event in events:
        if not event.endswith("\nEND:VEVENT"):
            raise ValueError("Evento incompleto na agenda do BCB")
        lines = event.splitlines()
        if "STATUS:CANCELLED" in lines or "STATUS:TENTATIVE" in lines:
            continue
        if not any(f"SUMMARY:{title}" in lines for title in titles):
            continue
        starts = [line for line in lines if line.startswith("DTSTART")]
        if len(starts) != 1:
            raise ValueError("Evento sem data única na agenda do BCB")
        day = _release_day(starts[0])
        offset = (day.year - as_of.year) * 12 + day.month - as_of.month
        if -6 <= offset <= 12:
            dates.setdefault(day.isoformat()[:7], set()).add(day.isoformat())
    # Duas notas em dias diferentes impedem inferir qual vale para a série.
    return {month: next(iter(days)) for month, days in dates.items() if len(days) == 1}


def fetch_calendar(as_of: date) -> dict[str, dict[str, str]]:
    """Uma agenda indisponível não deve interromper a coleta das séries."""
    result = {}
    for group, name in _GROUPS.items():
        try:
            response = requests.get(_URL + quote(name), timeout=6)
            response.raise_for_status()
            dates = _parse_calendar(response.content, name, as_of)
            if dates:
                result[group] = dates
        except (
            requests.RequestException,
            ValueError,
            OverflowError,
            ZoneInfoNotFoundError,
        ) as exc:
            log.warning(
                "Agenda do BCB indisponível para %s (%s)", group, type(exc).__name__
            )
    return result
