"""Informalidade, subutilização e desalento da PNAD Contínua, no Brasil e nos estados."""

import json
import math
import re
from datetime import UTC, datetime
from pathlib import Path

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

from observatorio.monthly import replace

FILE = Path("data/extensions/informality.json")
API = "https://servicodados.ibge.gov.br/api/v3/agregados"
SIDRA = "https://apisidra.ibge.gov.br/values"
RETRYABLE = (429, *range(500, 600))
MEASURES = ("informality", "underuse", "discouraged")
# Medida: tabela mensal, tabela trimestral e variável.
RATES = {"informality": (8513, 8529, 12466), "underuse": (6441, 4099, 4118), "discouraged": (6807, 6813, 9869)}
# Medida: tabela, variável, classificação, categoria das pessoas e categoria do total que forma a taxa.
PEOPLE = {
    "informality": (8501, 4090, 1350, 57303, 57302),
    "underuse": (6438, 1641, 604, 40286, 40287),
    "discouraged": (6438, 1641, 604, 46254, 46255),
}
PLACES = {("N1", 1), *(("N2", c) for c in range(1, 6)), *(("N3", c) for c in (
    11, 12, 13, 14, 15, 16, 17, 21, 22, 23, 24, 25, 26, 27, 28, 29, 31, 32, 33, 35, 41, 42, 43, 50, 51, 52, 53))}
# O IBGE não publica a subutilização destes dois trimestres móveis.
UNPUBLISHED = {("underuse", "2015-10"), ("underuse", "2015-11")}
FIRST_MONTH, FIRST_INFORMALITY, FIRST_QUARTER = "2012-03", "2015-12", "2015-4"


def _value(text):
    # O IBGE usa reticências e hífen para valor não disponível ou não existente.
    return None if text in ("...", "..", "-", "X") else float(text)


def _aggregated(payload, variable):
    """{(nível, código, categoria): (nome, {período: valor})} da API de Agregados."""
    result, = payload
    if int(result["id"]) != variable:
        raise ValueError("Variável inesperada no IBGE")
    out = {}
    for block in result["resultados"]:
        category = [int(k) for c in block["classificacoes"] for k in c["categoria"]]
        for item in block["series"]:
            place = item["localidade"]
            key = place["nivel"]["id"], int(place["id"]), *category
            if key in out:
                raise ValueError("Localidade repetida no IBGE")
            out[key] = place["nome"], {p: _value(v) for p, v in item["serie"].items()}
    return out


def _sidra(payload, variable):
    """Mesma estrutura, a partir das células da API SIDRA."""
    _, *cells = payload
    out: dict[tuple, tuple[str, dict]] = {}
    for cell in cells:
        if int(cell["D2C"]) != variable:
            raise ValueError("Variável inesperada no SIDRA")
        category = [int(cell["D4C"])] if "D4C" in cell else []
        _, values = out.setdefault(("N" + cell["NC"], int(cell["D1C"]), *category), (cell["D1N"], {}))
        if cell["D3C"] in values:
            raise ValueError("Período repetido no SIDRA")
        values[cell["D3C"]] = _value(cell["V"])
    return out


def fetch(session, table, variable, levels=("N1",), classification=None, categories=()):
    chosen = ",".join(map(str, categories))
    params = {"localidades": "|".join(f"{n}[all]" for n in levels)}
    if classification:
        params["classificacao"] = f"{classification}[{chosen}]"
    try:
        response = session.get(f"{API}/{table}/periodos/all/variaveis/{variable}", params=params, timeout=(10, 60))
        response.raise_for_status()
        return _aggregated(response.json(), variable)
    except requests.HTTPError as exc:
        if exc.response is None or exc.response.status_code not in (403, *RETRYABLE):
            raise
    except (requests.ConnectionError, requests.Timeout, requests.exceptions.ChunkedEncodingError):
        pass
    print(f"IBGE Agregados indisponível. Consultando a tabela {table} pelo SIDRA.")
    path = "/".join(f"{n.lower()}/all" for n in levels) + f"/v/{variable}/p/all"
    if classification:
        path += f"/c{classification}/{chosen}"
    response = session.get(f"{SIDRA}/t/{table}/{path}", timeout=(10, 60))
    response.raise_for_status()
    return _sidra(response.json(), variable)


def open_session():
    session = requests.Session()
    retry = Retry(total=2, backoff_factor=1, status_forcelist=RETRYABLE, retry_after_max=60, raise_on_status=False)
    session.mount("https://", HTTPAdapter(max_retries=retry))
    return session


def _month(period):
    return f"{period[:4]}-{period[4:]}"


def _quarter(period):
    return f"{period[:4]}-{int(period[4:])}"


def collect(session, now=None):
    monthly: dict[str, dict] = {}
    people: dict[str, list[dict]] = {}
    regional: dict[str, dict] = {}
    for key, (month_table, quarter_table, variable) in RATES.items():
        (_, values), = fetch(session, month_table, variable).values()
        monthly[key] = {_month(p): v for p, v in values.items()}
        regional[key] = fetch(session, quarter_table, variable, ("N1", "N2", "N3"))
    for key, (table, variable, classification, part, whole) in PEOPLE.items():
        found = fetch(session, table, variable, ("N1",), classification, (part, whole))
        people[key] = [{_month(p): v for p, v in found["N1", 1, c][1].items()} for c in (part, whole)]
    if len({max(v) for v in monthly.values()} | {max(v) for pair in people.values() for v in pair}) != 1:
        raise ValueError("Mês final divergente entre as tabelas do IBGE")
    if len({max(values) for found in regional.values() for _, values in found.values()}) != 1:
        raise ValueError("Trimestre final divergente entre as tabelas do IBGE")
    months = sorted(monthly["underuse"])
    quarters = [q for q in sorted(map(_quarter, regional["informality"]["N1", 1][1])) if q >= FIRST_QUARTER]
    data = {
        "schema_version": 1,
        "collected_at": (now or datetime.now(UTC)).isoformat(),
        "dates": [f"{m}-01" for m in months],
        "quarters": quarters,
        "series": {
            "rates": {k: [monthly[k].get(m) for m in months] for k in MEASURES},
            "people": {k: [people[k][0].get(m) for m in months] for k in MEASURES},
            "bases": {k: [people[k][1].get(m) for m in months] for k in MEASURES},
            "places": [_place(level, code, regional, quarters) for level, code in sorted(regional["informality"])],
        },
    }
    return validate(data)


def _place(level, code, regional, quarters):
    out = {"level": level, "code": code, "name": regional["informality"][level, code][0]}
    for key in MEASURES:
        values = {_quarter(p): v for p, v in regional[key][level, code][1].items()}
        out[key] = [values.get(q) for q in quarters]
    return out


def _consecutive(labels, step, first):
    numbers = [int(x[:4]) * step + int(x[5:]) - 1 for x in labels]
    return bool(labels) and labels[0] == first and numbers == list(range(numbers[0], numbers[0] + len(numbers)))


def _valid(value, top):
    return type(value) in (int, float) and math.isfinite(value) and 0 < value <= top


def _check_month(key, month, rate, part, whole):
    if (key == "informality" and month < FIRST_INFORMALITY) or (key, month) in UNPUBLISHED:
        if rate is not None:
            raise ValueError(f"Taxa inesperada em {key} {month}")
        return
    if not (_valid(rate, 100) and _valid(whole, 1e6) and _valid(part, whole)):
        raise ValueError(f"Valor inválido em {key} {month}")
    # A taxa publicada precisa sair das pessoas publicadas, salvo arredondamento.
    if abs(100 * part / whole - rate) > 0.11:
        raise ValueError(f"Taxa e pessoas não conferem em {key} {month}")


def validate(data: dict) -> dict:
    dates, quarters, series = data["dates"], data["quarters"], data["series"]
    if data.get("schema_version") != 1 or datetime.fromisoformat(data["collected_at"]).tzinfo is None:
        raise ValueError("Identificação inválida na informalidade")
    if not all(re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])-01", d) for d in dates) \
            or not all(re.fullmatch(r"\d{4}-[1-4]", q) for q in quarters):
        raise ValueError("Período inválido na informalidade")
    months = [d[:7] for d in dates]
    if not _consecutive(months, 12, FIRST_MONTH) or not _consecutive(quarters, 4, FIRST_QUARTER):
        raise ValueError("Períodos ausentes ou fora de ordem na informalidade")
    for key in MEASURES:
        columns = [series[part][key] for part in ("rates", "people", "bases")]
        if any(len(column) != len(months) for column in columns):
            raise ValueError(f"Histórico incompleto em {key}")
        for values in zip(months, *columns, strict=True):
            _check_month(key, *values)
    places = series["places"]
    if {(p["level"], p["code"]) for p in places} != PLACES or len(places) != len(PLACES):
        raise ValueError("Cobertura territorial incompleta na informalidade")
    for place in places:
        for key in MEASURES:
            if len(place[key]) != len(quarters) or not all(_valid(v, 100) for v in place[key]):
                raise ValueError(f"Valor inválido em {key} · {place['name']}")
    return data


def load_informality(root: Path) -> dict:
    return validate(json.loads((root / FILE).read_text(encoding="utf-8")))


def publish(root: Path, data: dict) -> bool:
    validate(data)
    old = load_informality(root) if (root / FILE).exists() else None
    if old and data["quarters"][-1] < old["quarters"][-1]:
        raise ValueError("Coleta anterior à já publicada")
    return replace(root / FILE, data, old)
