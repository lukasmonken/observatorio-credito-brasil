"""Vendas do comércio varejista no Brasil e nos estados, da Pesquisa Mensal de Comércio do IBGE."""

import json
import math
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime
from pathlib import Path

from observatorio.informality import fetch
from observatorio.monthly import replace
from observatorio.state_gdp import STATES

FILE = Path("data/extensions/state_retail.json")
TABLE, CLASSIFICATION = 8880, 11046
INDEX, ADJUSTED, TWELVE = 7169, 7170, 11711
REVENUE, VOLUME = 56733, 56734
FIRST = date(2000, 1, 1)
SERIES = ("volume", "adjusted", "revenue")
IDS = ["BR", *(sigla for sigla, _ in STATES.values())]


def _months(count: int) -> list[str]:
    return [date(FIRST.year + n // 12, n % 12 + 1, 1).isoformat() for n in range(count)]


def twelve(values: list[float], i: int) -> float:
    """Variação das vendas de 12 meses sobre os 12 meses anteriores, em %."""
    return 100 * (sum(values[i - 11:i + 1]) / sum(values[i - 23:i - 11]) - 1)


def validate(data: dict) -> dict:
    if (not isinstance(data, dict) or data.get("schema_version") != 1 or data.get("table") != TABLE
            or datetime.fromisoformat(data["collected_at"]).tzinfo is None):
        raise ValueError("Identificação inválida no comércio por estado")
    dates = data["dates"]
    if len(dates) < 24 or dates != _months(len(dates)) or dates[-1] >= data["collected_at"][:7]:
        raise ValueError("Meses ausentes ou fora de ordem no comércio por estado")
    if [p["id"] for p in data["places"]] != IDS:
        raise ValueError("Cobertura territorial incompleta no comércio por estado")
    series = data["series"]
    if tuple(series) != SERIES:
        raise ValueError("Medidas ausentes no comércio por estado")
    for places in series.values():
        if list(places) != IDS:
            raise ValueError("Cobertura territorial incompleta no comércio por estado")
        for sigla, values in places.items():
            if len(values) != len(dates) or not all(type(v) is float and math.isfinite(v) and 1 <= v <= 2000 for v in values):
                raise ValueError(f"Índice inválido no comércio de {sigla}")
    # A variação do país fica entre a menor e a maior dos estados.
    last = {sigla: twelve(values, len(dates) - 1) for sigla, values in series["volume"].items()}
    states = [v for sigla, v in last.items() if sigla != "BR"]
    if not min(states) <= last["BR"] <= max(states):
        raise ValueError("Variação do Brasil incompatível com a dos estados no comércio")
    return data


def load_state_retail(root: Path) -> dict:
    return validate(json.loads((root / FILE).read_text(encoding="utf-8")))


def collect(session, now=None) -> dict:
    found: dict[tuple, dict] = {}
    queries = [(INDEX, (REVENUE,)), (INDEX, (VOLUME,)), (ADJUSTED, (VOLUME,)), (TWELVE, (VOLUME,))]
    with ThreadPoolExecutor(4) as pool:
        answers = pool.map(lambda q: fetch(session, TABLE, q[0], ("N1", "N3"), CLASSIFICATION, q[1]), queries)
    for (variable, _), answer in zip(queries, answers, strict=True):
        for (_, code, category), (_, values) in answer.items():
            found[variable, category, code] = values
    periods = sorted(found[INDEX, VOLUME, 1])
    codes = [1, *STATES]
    if len(found) != 4 * len(codes) or any(sorted(values) != periods for values in found.values()):
        raise ValueError("Meses ou estados divergentes no comércio")

    def series(variable, category):
        return {sigla: [found[variable, category, code][p] for p in periods] for sigla, code in zip(IDS, codes, strict=True)}

    data = validate({
        "schema_version": 1, "collected_at": (now or datetime.now(UTC)).isoformat(), "table": TABLE,
        "dates": [f"{p[:4]}-{p[4:]}-01" for p in periods],
        "places": [{"id": "BR", "name": "Brasil"}, *({"id": sigla, "name": name} for sigla, name in STATES.values())],
        "series": {"volume": series(INDEX, VOLUME), "adjusted": series(ADJUSTED, VOLUME), "revenue": series(INDEX, REVENUE)},
    })
    # O IBGE publica a mesma variação com uma casa decimal. A conta do site precisa chegar ao mesmo número.
    for sigla, published in series(TWELVE, VOLUME).items():
        for i in range(23, len(periods)):
            if published[i] is None or abs(twelve(data["series"]["volume"][sigla], i) - published[i]) > 0.0501:
                raise ValueError(f"Variação em 12 meses diferente da publicada pelo IBGE em {sigla}, {periods[i]}")
    return data


def publish(root: Path, data: dict) -> bool:
    validate(data)
    return replace(root / FILE, data, load_state_retail(root) if (root / FILE).exists() else None)
