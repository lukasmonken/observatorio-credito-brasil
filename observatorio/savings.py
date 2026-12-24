"""Rendimento mensal do CDI e da poupança, distribuído pelo SGS."""

import json
from datetime import date, datetime
from pathlib import Path

from observatorio.monthly import check_months, fetch_months, replace

# As alíquotas de imposto usadas na tela valem para aplicações feitas a partir desta data.
START = date(2005, 1, 1)
# Primeiro dia 1º depois da mudança de regra, em 04/05/2012.
NEW_START = date(2012, 6, 1)
FILE = Path("data/extensions/savings.json")
CDI, SAVINGS_OLD, SAVINGS_NEW = 4391, 7828, 196
CODES = [CDI, SAVINGS_OLD, SAVINGS_NEW]


def validate(payload: dict) -> dict:
    if (not isinstance(payload, dict) or payload.get("schema_version") != 1
            or payload.get("codes") != {"cdi": CDI, "savings_old": SAVINGS_OLD, "savings_new": SAVINGS_NEW}
            or payload.get("new_start") != NEW_START.isoformat() or not isinstance(payload.get("series"), dict)):
        raise ValueError("Catálogo de CDI e poupança inválido")
    series, new = payload["series"], str(SAVINGS_NEW)
    check_months({**payload, "series": {k: v for k, v in series.items() if k != new}},
                 (CDI, SAVINGS_OLD), START, "CDI e poupança")
    dates = payload["dates"]
    if NEW_START.isoformat() not in dates:
        raise ValueError("Histórico curto em CDI e poupança")
    first = dates.index(NEW_START.isoformat())
    check_months({**payload, "dates": dates[first:], "series": {new: series.get(new)}},
                 (SAVINGS_NEW,), NEW_START, "poupança")
    if any(value > 3 for values in series.values() for value in values):
        raise ValueError("Taxa mensal fora do intervalo em CDI e poupança")
    # A regra nova nunca rende mais que a antiga.
    if any(b > a for a, b in zip(series[str(SAVINGS_OLD)][first:], series[new], strict=True)):
        raise ValueError("Regras da poupança incompatíveis")
    return payload


def load_savings(root: Path) -> dict:
    return validate(json.loads((root / FILE).read_text(encoding="utf-8")))


def collect(client, collected_at: datetime) -> dict:
    dates, series = fetch_months(client, (CDI, SAVINGS_OLD), START, collected_at)
    new_dates, new = fetch_months(client, (SAVINGS_NEW,), NEW_START, collected_at)
    if new_dates[-1] != dates[-1]:
        raise ValueError("Mês final divergente em CDI e poupança")
    return validate({"schema_version": 1, "collected_at": collected_at.isoformat(), "dates": dates,
                     "new_start": NEW_START.isoformat(),
                     "codes": {"cdi": CDI, "savings_old": SAVINGS_OLD, "savings_new": SAVINGS_NEW},
                     "series": {**series, **new}})


def publish(root: Path, payload: dict) -> bool:
    validate(payload)
    return replace(root / FILE, payload, load_savings(root) if (root / FILE).exists() else None)
