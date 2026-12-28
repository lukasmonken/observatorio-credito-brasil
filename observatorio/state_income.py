"""Rendimento médio do trabalho no Brasil e nos estados, por trimestre, da PNAD Contínua."""

import json
import math
import re
from datetime import UTC, datetime
from pathlib import Path

from observatorio.informality import PLACES, _consecutive, _quarter, fetch
from observatorio.monthly import replace

FILE = Path("data/extensions/state_income.json")
# Rendimento habitual em todos os trabalhos, a preços do trimestre mais recente.
TABLE, VARIABLE = 6472, 5933
FIRST = "2012-1"
CODES = {code for level, code in PLACES if level == "N3"} | {1}


def validate(data: dict) -> dict:
    if (not isinstance(data, dict) or data.get("schema_version") != 1 or data.get("table") != TABLE
            or data.get("variable") != VARIABLE or datetime.fromisoformat(data["collected_at"]).tzinfo is None):
        raise ValueError("Identificação inválida na renda por estado")
    dates, places, series = data["dates"], data["places"], data["series"]
    if not all(re.fullmatch(r"\d{4}-[1-4]", q) for q in dates) or not _consecutive(dates, 4, FIRST):
        raise ValueError("Trimestres ausentes ou fora de ordem na renda por estado")
    if {p["code"] for p in places} != CODES or len(places) != len(CODES) or set(series) != set(map(str, CODES)):
        raise ValueError("Cobertura territorial incompleta na renda por estado")
    for place in places:
        values = series[str(place["code"])]
        if len(values) != len(dates) or not all(type(v) is int and math.isfinite(v) and 300 <= v <= 50000 for v in values):
            raise ValueError(f"Valor inválido na renda · {place['name']}")
    # A média do país fica entre o menor e o maior estado.
    for i, quarter in enumerate(dates):
        states = [values[i] for code, values in series.items() if code != "1"]
        if not min(states) < series["1"][i] < max(states):
            raise ValueError(f"Média do Brasil incompatível com os estados em {quarter}")
    return data


def load_state_income(root: Path) -> dict:
    return validate(json.loads((root / FILE).read_text(encoding="utf-8")))


def collect(session, now=None) -> dict:
    found = fetch(session, TABLE, VARIABLE, ("N1", "N3"))
    rows = {code: (name, {_quarter(p): v for p, v in values.items()}) for (_, code), (name, values) in found.items()}
    dates = sorted(rows[1][1])
    if any(sorted(values) != dates or None in values.values() for _, values in rows.values()):
        raise ValueError("Trimestres divergentes entre os estados")
    return validate({
        "schema_version": 1, "collected_at": (now or datetime.now(UTC)).isoformat(), "table": TABLE, "variable": VARIABLE,
        "dates": dates, "places": [{"code": code, "name": rows[code][0]} for code in sorted(rows)],
        "series": {str(code): [int(rows[code][1][q]) for q in dates] for code in sorted(rows)},
    })


def publish(root: Path, data: dict) -> bool:
    validate(data)
    return replace(root / FILE, data, load_state_income(root) if (root / FILE).exists() else None)
