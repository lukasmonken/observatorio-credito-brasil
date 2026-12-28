"""Cotação diária de fechamento (PTAX, venda) de dez moedas em reais, distribuída pelo SGS."""

import json
import math
from datetime import date, datetime, timedelta
from pathlib import Path

from observatorio.credit_detail import BRASILIA
from observatorio.monthly import replace

START = date(1999, 1, 4)
FILE = Path("data/extensions/exchange_rates.json")
CODES = {"USD": 1, "EUR": 21619, "GBP": 21623, "JPY": 21621, "CHF": 21625,
         "CAD": 21635, "AUD": 21633, "DKK": 21627, "NOK": 21629, "SEK": 21631}
# Cada coleta relê os últimos dias. Se algum mudou na fonte, o histórico inteiro é baixado de novo.
OVERLAP = timedelta(days=45)
# Em cinco dias desde 1999, só o dólar foi cotado. Acima deste número, falta dado na fonte.
MAX_MISSING = 12


def validate(payload: dict) -> dict:
    if not isinstance(payload, dict) or payload.get("schema_version") != 1 or payload.get("codes") != CODES:
        raise ValueError("Catálogo de câmbio inválido")
    collected = datetime.fromisoformat(str(payload.get("collected_at")))
    dates, series = payload.get("dates"), payload.get("series")
    if collected.tzinfo is None or not isinstance(dates, list) or not dates:
        raise ValueError("Coleta ou período ausente em câmbio")
    days = [date.fromisoformat(str(day)) for day in dates]
    if (days[0] != START or days[-1] > collected.astimezone(BRASILIA).date()
            or any(not 1 <= (b - a).days <= 10 for a, b in zip(days, days[1:], strict=False))):
        raise ValueError("Dias repetidos, fora de ordem ou ausentes em câmbio")
    if any(day.weekday() > 4 for day in days):
        raise ValueError("Cotação em fim de semana")
    if not isinstance(series, dict) or list(series) != [str(code) for code in CODES.values()]:
        raise ValueError("Moedas incompletas em câmbio")
    for code, values in series.items():
        if not isinstance(values, list) or len(values) != len(days):
            raise ValueError(f"Histórico incompleto na SGS {code}")
        if any(type(v) not in (int, float) or not math.isfinite(v) or not 0.001 < v < 100 for v in values):
            raise ValueError(f"Cotação inválida na SGS {code}")
        # A maior variação em um dia desde 1999 foi de 14,5%, no franco suíço, em 15/01/2015.
        if any(not 0.75 < b / a < 1.25 for a, b in zip(values, values[1:], strict=False)):
            raise ValueError(f"Variação fora do esperado na SGS {code}")
    return payload


def load_exchange_rates(root: Path) -> dict:
    return validate(json.loads((root / FILE).read_text(encoding="utf-8")))


def _fetch(client, code: int, start: date, end: date) -> dict[str, float]:
    found: dict[str, float] = {}
    for row in client.fetch(code, start, end):
        day = datetime.strptime(row["data"], "%d/%m/%Y").date()
        if not start <= day <= end or not isinstance(row["valor"], str) or day.isoformat() in found:
            raise ValueError(f"Observação inválida ou repetida na SGS {code}")
        found[day.isoformat()] = float(row["valor"])
    return found


def collect(client, collected_at: datetime, old: dict | None = None) -> dict:
    today = collected_at.astimezone(BRASILIA).date()
    start = max(START, date.fromisoformat(old["dates"][-1]) - OVERLAP) if old else START
    fresh = {code: _fetch(client, code, start, today) for code in CODES.values()}
    known = [set(values) for values in fresh.values()]
    # Vale o dia com todas as moedas. Uma divulgação parcial aguarda a próxima coleta.
    dates = sorted(set.intersection(*known))
    if not dates or len({day for day in set.union(*known) if day < dates[-1]} - set(dates)) > MAX_MISSING:
        raise ValueError("Cobertura diária divergente entre as moedas")
    series = {str(code): [values[day] for day in dates] for code, values in fresh.items()}
    if old:
        cut = next((i for i, day in enumerate(old["dates"]) if day >= start.isoformat()), len(old["dates"]))
        kept = len(old["dates"]) - cut
        if old["dates"][cut:] != dates[:kept] or any(old["series"][code][cut:] != values[:kept] for code, values in series.items()):
            return collect(client, collected_at)
        dates = old["dates"][:cut] + dates
        series = {code: old["series"][code][:cut] + values for code, values in series.items()}
    return validate({"schema_version": 1, "collected_at": collected_at.isoformat(), "codes": CODES, "dates": dates, "series": series})


def publish(root: Path, payload: dict) -> bool:
    validate(payload)
    return replace(root / FILE, payload, load_exchange_rates(root) if (root / FILE).exists() else None)
