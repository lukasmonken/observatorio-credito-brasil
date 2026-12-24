"""Coleta e publicação comuns às bases mensais formadas por várias séries do SGS."""

import json
import math
from datetime import date, datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory

from observatorio.credit_detail import BRASILIA, _months


def fetch_months(client, codes, start: date, collected_at: datetime):
    """Exige os mesmos meses em todas as séries. Uma divulgação parcial aguarda a próxima coleta."""
    end = collected_at.astimezone(BRASILIA).date().replace(day=1) - timedelta(days=1)
    dates: list[str] = []
    series = {}
    for code in codes:
        monthly = {}
        for row in client.fetch(code, start, end):
            day = datetime.strptime(row["data"], "%d/%m/%Y").date()
            if day in monthly or day.day != 1 or not start <= day <= end or not isinstance(row["valor"], str):
                raise ValueError(f"Observação inválida ou repetida na SGS {code}")
            value = float(row["valor"])
            monthly[day] = int(value) if value.is_integer() else value
        months = [day.isoformat() for day in sorted(monthly)]
        dates = dates or months
        if not dates or dates != months:
            raise ValueError(f"Cobertura mensal divergente na SGS {code}")
        series[str(code)] = [monthly[day] for day in sorted(monthly)]
    return dates, series


def check_months(payload: dict, codes, start: date, label: str) -> None:
    """Período contínuo, todas as séries presentes e valores numéricos não negativos."""
    collected = datetime.fromisoformat(str(payload.get("collected_at")))
    dates = payload.get("dates")
    if collected.tzinfo is None or not isinstance(dates, list) or not dates:
        raise ValueError(f"Coleta ou período ausente em {label}")
    end = date.fromisoformat(str(dates[-1]))
    if end >= collected.astimezone(BRASILIA).date().replace(day=1) or dates != _months(start, end):
        raise ValueError(f"Competências incompletas ou fora do período em {label}")
    series = payload.get("series")
    if not isinstance(series, dict) or set(series) != set(map(str, codes)):
        raise ValueError(f"Cobertura SGS incompleta em {label}")
    for code, values in series.items():
        if not isinstance(values, list) or len(values) != len(dates):
            raise ValueError(f"Histórico incompleto na SGS {code}")
        if any(type(v) not in (int, float) or not math.isfinite(v) or v < 0 for v in values):
            raise ValueError(f"Valor inválido na SGS {code}")


def replace(target: Path, payload: dict, old: dict | None) -> bool:
    """Substituição atômica. Revisões são aceitas, regressões e regravações vazias não."""
    if old is not None:
        if old["series"] == payload["series"]:
            return False
        if (payload["dates"][-1] < old["dates"][-1]
                or datetime.fromisoformat(payload["collected_at"]) < datetime.fromisoformat(old["collected_at"])):
            raise ValueError("Coleta anterior à já publicada")
    target.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=target.parent) as staging:
        temp = Path(staging) / target.name
        temp.write_text(json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n",
                        encoding="utf-8")
        temp.replace(target)
    return True
