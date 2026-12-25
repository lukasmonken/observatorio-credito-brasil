"""Salário mínimo mensal, distribuído pelo SGS. Inclui o mês corrente."""

import json
import math
from datetime import date, datetime
from pathlib import Path

from observatorio.credit_detail import BRASILIA, _months
from observatorio.monthly import replace

START = date(2000, 1, 1)
FILE = Path("data/extensions/minimum_wage.json")
CODE = 1619


def validate(payload: dict) -> dict:
    if not isinstance(payload, dict) or payload.get("schema_version") != 1 or payload.get("code") != CODE:
        raise ValueError("Catálogo de salário mínimo inválido")
    collected = datetime.fromisoformat(str(payload.get("collected_at")))
    dates, series = payload.get("dates"), payload.get("series")
    if collected.tzinfo is None or not isinstance(dates, list) or not dates:
        raise ValueError("Coleta ou período ausente em salário mínimo")
    end = date.fromisoformat(str(dates[-1]))
    if end > collected.astimezone(BRASILIA).date() or dates != _months(START, end):
        raise ValueError("Meses incompletos ou fora do período em salário mínimo")
    values = series.get(str(CODE)) if isinstance(series, dict) and len(series) == 1 else None
    if not isinstance(values, list) or len(values) != len(dates):
        raise ValueError("Histórico incompleto em salário mínimo")
    if any(type(v) not in (int, float) or not math.isfinite(v) or v < 100 for v in values):
        raise ValueError("Valor inválido em salário mínimo")
    # O mínimo não cai, e nenhum reajuste desde 2000 chegou a 25%. Fora disso, é erro na fonte.
    if any(not a <= b < a * 1.25 for a, b in zip(values, values[1:], strict=False)):
        raise ValueError("Variação fora do esperado em salário mínimo")
    return payload


def load_minimum_wage(root: Path) -> dict:
    return validate(json.loads((root / FILE).read_text(encoding="utf-8")))


def collect(client, collected_at: datetime) -> dict:
    today = collected_at.astimezone(BRASILIA).date()
    monthly: dict[date, float] = {}
    for row in client.fetch(CODE, START, today):
        day = datetime.strptime(row["data"], "%d/%m/%Y").date()
        if day in monthly or day.day != 1 or not START <= day <= today or not isinstance(row["valor"], str):
            raise ValueError("Observação inválida ou repetida em salário mínimo")
        value = float(row["valor"])
        monthly[day] = int(value) if value.is_integer() else value
    days = sorted(monthly)
    return validate({"schema_version": 1, "collected_at": collected_at.isoformat(), "code": CODE,
                     "dates": [day.isoformat() for day in days], "series": {str(CODE): [monthly[day] for day in days]}})


def publish(root: Path, payload: dict) -> bool:
    validate(payload)
    return replace(root / FILE, payload, load_minimum_wage(root) if (root / FILE).exists() else None)
