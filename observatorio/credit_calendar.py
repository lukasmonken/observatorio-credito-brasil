"""Dias úteis financeiros do calendário nacional da ANBIMA."""

from calendar import monthrange
from datetime import date, timedelta
from functools import lru_cache

from dateutil.easter import easter


@lru_cache(maxsize=128)
def _holidays(year: int) -> frozenset[date]:
    # Calendário de reservas bancárias. O último dia útil do ano conta.
    fixed = {(1, 1), (4, 21), (5, 1), (9, 7), (10, 12), (11, 2), (11, 15), (12, 25)}
    if year >= 2024:
        fixed.add((11, 20))
    sunday = easter(year)
    # Carnaval (segunda e terça), Sexta-feira Santa e Corpus Christi.
    movable = {sunday + timedelta(days=d) for d in (-48, -47, -2, 60)}
    return frozenset({date(year, m, d) for m, d in fixed} | movable)


def is_business_day(day: date) -> bool:
    return day.weekday() < 5 and day not in _holidays(day.year)


@lru_cache(maxsize=1200)
def business_days(year: int, month: int) -> int:
    """Conta cada dia uma vez, inclusive quando dois feriados coincidem."""
    return sum(is_business_day(date(year, month, d)) for d in range(1, monthrange(year, month)[1] + 1))
