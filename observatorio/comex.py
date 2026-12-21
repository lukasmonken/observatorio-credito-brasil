"""Comércio aduaneiro de bens. Os valores do MDIC são inteiros em US$ FOB."""

from datetime import date
import json
from pathlib import Path
import re

TARGET = Path("data/extensions/comex.json")
SOURCE = "https://comexstat.mdic.gov.br/pt/geral"
OTHER = "Demais parceiros"
RESIDUAL = "Diferença sem capítulo"
WINDOW = 24
TOP = 12


def calendar(end: date) -> list[str]:
    index = end.year * 12 + end.month - 1
    return [
        date(i // 12, i % 12 + 1, 1).isoformat()
        for i in range(index - WINDOW + 1, index + 1)
    ]


def _value(v):
    return type(v) is int and 0 <= v <= 2**53 - 1


def validate(data: dict) -> dict:
    if (
        not isinstance(data, dict)
        or data.get("source_url") != SOURCE
        or data.get("unit") != "US$ FOB"
    ):
        raise ValueError("Fonte ou unidade inválida no Comex Stat")
    months = data.get("months")
    if not isinstance(months, list) or len(months) != WINDOW:
        raise ValueError("Janela incompleta no Comex Stat")
    last = date.fromisoformat(months[-1])
    updated = date.fromisoformat(data["source_updated_at"])
    if months != calendar(last) or last >= updated.replace(day=1):
        raise ValueError("Mês em aberto ou lacuna no Comex Stat")
    countries, products = data["countries"], data["products"]
    if (
        not isinstance(countries, list)
        or len(countries) != TOP + 1
        or countries[-1] != OTHER
        or not all(isinstance(c, str) and c.strip() for c in countries)
        or len(set(countries)) != len(countries)
    ):
        raise ValueError("Parceiros inválidos no Comex Stat")
    if (
        not isinstance(products, dict)
        or products.get("NA") != RESIDUAL
        or not all(
            (k == "NA" or re.fullmatch("[0-9]{2}", k))
            and isinstance(v, str)
            and v.strip()
            for k, v in products.items()
        )
    ):
        raise ValueError("Capítulos inválidos no Comex Stat")
    totals = data["totals"]
    if (
        not isinstance(totals, list)
        or len(totals) != WINDOW
        or any(
            not isinstance(pair, list)
            or len(pair) != 2
            or any(not _value(v) or not v for v in pair)
            for pair in totals
        )
    ):
        raise ValueError("Totais incompletos no Comex Stat")
    # Matriz densa. Par ausente na consulta detalhada só vale zero após conciliação.
    series = data["series"]
    if not isinstance(series, list) or len(series) != len(countries) * len(products):
        raise ValueError("Matriz incompleta no Comex Stat")
    seen = set()
    sums, residual = [0] * (WINDOW * 2), [0] * (WINDOW * 2)
    for row in series:
        if not isinstance(row, list) or len(row) != WINDOW * 2 + 2:
            raise ValueError("Histórico incompleto no Comex Stat")
        country, code, *values = row
        if country not in countries or code not in products or (country, code) in seen:
            raise ValueError("Par país/produto duplicado ou inválido")
        seen.add((country, code))
        for i, value in enumerate(values):
            if not _value(value):
                raise ValueError("Valor FOB inválido")
            sums[i] += value
            if code == "NA":
                residual[i] += value
    if sums != [v for pair in totals for v in pair]:
        raise ValueError("Comex Stat diverge dos totais oficiais")
    if any(diff * 1000 > total for diff, total in zip(residual, sums)):
        raise ValueError("Diferença sem capítulo acima de 0,1% do total nacional")
    return data


def load_comex(root: Path) -> dict:
    return validate(json.loads((root / TARGET).read_text(encoding="utf-8")))
