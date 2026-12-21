"""Official SIDRA inflation observations, separate from SGS series identifiers."""
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path
import re
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

TABLES = {
    "7060": {"name": "IPCA", "variables": ["63", "69", "2265", "66"]},
    "7063": {"name": "INPC", "variables": ["44", "68", "2292", "45"]},
    "7062": {"name": "IPCA-15", "variables": ["355", "356", "1120", "357"]},
}
COLUMNS = ["date", "location", "category", "monthly", "ytd", "annual", "weight"]
MISSING = {"...", "..", "X", "x", ""}


def number(value):
    if value == "-":
        return 0.0
    if value in MISSING:
        return None
    result = float(value)
    if not math.isfinite(result):
        raise ValueError("Valor não finito recebido do IBGE")
    return result


def category_level(name):
    if name == "Índice geral":
        return 0
    match = re.match(r"^(\d+)\.", name)
    levels = {1: 1, 2: 2, 4: 3, 7: 4}
    if not match or len(match[1]) not in levels:
        raise ValueError(f"Categoria IBGE sem hierarquia reconhecida: {name}")
    return levels[len(match[1])]


def normalize(table, responses):
    variables = TABLES[table]["variables"]
    cells: dict[tuple, dict[str, float | None]] = {}
    categories, locations = {}, {}
    for response in responses:
        if not isinstance(response, list) or len(response) < 2:
            raise ValueError("Resposta SIDRA vazia ou inválida")
        header = response[0]
        def dimension(label):
            matches = [k[:-1] for k, v in header.items() if k.endswith("N") and v == label]
            if len(matches) != 1:
                raise ValueError(f"Dimensão ausente: {label}")
            return matches[0]
        variable, period = dimension("Variável"), dimension("Mês")
        category = dimension("Geral, grupo, subgrupo, item e subitem")
        geographic = [k[:-1] for k in header if re.fullmatch(r"D\d+N", k) and k[:-1] not in {variable, period, category}]
        if len(geographic) != 1:
            raise ValueError("Dimensão geográfica ambígua")
        locality = geographic[0]
        for item in response[1:]:
            var = item[variable + "C"]
            if var not in variables or item["MN"] != "%":
                raise ValueError("Variável ou unidade inesperada")
            ref = item[period + "C"]
            if not re.fullmatch(r"\d{4}(0[1-9]|1[0-2])", ref):
                raise ValueError("Referência inválida")
            loc, cat = item[locality + "C"], item[category + "C"]
            name = item[category + "N"]
            categories[cat] = {"name": name, "level": category_level(name)}
            locations[loc] = {"name": item[locality + "N"], "level": item["NC"]}
            key = (f"{ref[:4]}-{ref[4:]}-01", loc, cat)
            values = cells.setdefault(key, {})
            value = number(item["V"])
            if var in values and values[var] != value:
                raise ValueError("Observação duplicada com valores divergentes")
            values[var] = value
    rows = []
    for key, values in sorted(cells.items()):
        if set(values) != set(variables):
            raise ValueError("Coleta parcial: faltam medidas")
        rows.append([*key, *[values[v] for v in variables]])
    return _dataset(table, categories, locations, rows)


def _dataset(table, categories, locations, rows):
    result = {"schema_version": 1, "table": table, "name": TABLES[table]["name"],
              "source_url": f"https://sidra.ibge.gov.br/tabela/{table}", "columns": COLUMNS,
              "categories": categories, "locations": locations, "rows": rows,
              "created_at": datetime.now(timezone.utc).isoformat()}
    validate(result)
    return result


def validate(data):
    if data.get("schema_version") != 1 or data.get("columns") != COLUMNS or data.get("table") not in TABLES:
        raise ValueError("Formato do detalhamento de inflação inválido")
    rows = data["rows"]
    if not rows or not any(c["level"] == 4 for c in data["categories"].values()) or len(data["locations"]) < 2:
        raise ValueError("Cobertura de inflação incompleta")
    keys = set()
    for row in rows:
        if (len(row) != 7 or row[1] not in data["locations"] or row[2] not in data["categories"]
                or not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])-01", row[0])):
            raise ValueError("Observação inválida")
        key = tuple(row[:3])
        if key in keys:
            raise ValueError("Observação duplicada")
        keys.add(key)
        if any(v is not None and (not isinstance(v, (float, int)) or not math.isfinite(v)) for v in row[3:]):
            raise ValueError("Valor inválido")
        if any(v is not None and v <= -100 for v in row[3:6]):
            raise ValueError("Variação de preços impossível")
        if row[6] is not None and not 0 <= row[6] <= 100:
            raise ValueError("Peso fora do intervalo")
    general = [r for r in rows if r[1:3] == ["1", "7169"] and r[3] is not None]
    if len(general) < 24:
        raise ValueError("Histórico nacional insuficiente")
    months = sorted(int(r[0][:4]) * 12 + int(r[0][5:7]) for r in general)
    if any(b - a != 1 for a, b in zip(months, months[1:])):
        raise ValueError("Lacuna no histórico nacional")
    expected = {(r[0], loc) for r in general for loc in data["locations"]}
    covered = {(r[0], r[1]) for r in rows if r[2] == "7169" and r[3] is not None}
    if expected != covered:
        raise ValueError("Localidade sem uma das referências do índice geral")
    return data


HISTORY = 36
ALL_LOCATIONS = "N1[1]|N6[all]|N7[all]"


def _fetch(session, table, count, territory, category="all"):
    variables = "|".join(TABLES[table]["variables"])
    url = f"https://servicodados.ibge.gov.br/api/v3/agregados/{table}/periodos/-{count}/variaveis/{variables}"
    response = session.get(url, params={"localidades": territory, "classificacao": f"315[{category}]"}, timeout=(15, 90))
    response.raise_for_status()
    raw = response.json()
    if (not isinstance(raw, list) or len(raw) != len(TABLES[table]["variables"])
            or {item["id"] for item in raw} != set(TABLES[table]["variables"])
            or any(item["unidade"] != "%" for item in raw)):
        raise ValueError("Variáveis ou unidades inesperadas na API de agregados do IBGE")
    return raw


def _coverage(summary):
    # A consulta conjunta fornece o nome canônico, inclusive nas regiões metropolitanas.
    general, = summary[0]["resultados"]
    if set(general["classificacoes"][0]["categoria"]) != {"7169"}:
        raise ValueError("Índice geral ausente na consulta de cobertura")
    places = {}
    refs = sorted(general["series"][0]["serie"])
    if len(refs) != HISTORY or not all(re.fullmatch(r"\d{4}(0[1-9]|1[0-2])", ref) for ref in refs):
        raise ValueError("Histórico solicitado ao IBGE incompleto")
    for entry in general["series"]:
        location = entry["localidade"]
        code, level = location["id"], location["nivel"]["id"]
        if level not in {"N1", "N6", "N7"} or code in places or sorted(entry["serie"]) != refs:
            raise ValueError("Cobertura territorial ou temporal inconsistente")
        places[code] = {"name": location["nome"], "level": level[1:]}
    if places.get("1", {}).get("level") != "1" or len(places) < 2:
        raise ValueError("Brasil ou localidades ausentes na cobertura")
    return places, refs


def _block(table, raw, places, refs):
    """Organiza as quatro medidas de uma mesma célula antes de incluir a observação."""
    categories: dict[str, dict] = {}
    series: dict[tuple[str, str], dict] = {}
    for variable in raw:
        for result in variable["resultados"]:
            hierarchy, = result["classificacoes"]
            (code, name), = hierarchy["categoria"].items()
            if hierarchy["id"] != "315" or (code in categories and categories[code]["name"] != name):
                raise ValueError("Hierarquia SIDRA inconsistente")
            categories[code] = {"name": name, "level": category_level(name)}
            if {x["localidade"]["id"] for x in result["series"]} != places.keys():
                raise ValueError("Localidades ausentes no detalhamento do IBGE")
            for item in result["series"]:
                location = item["localidade"]
                loc = location["id"]
                values = series.setdefault((loc, code), {})
                if (location["nivel"]["id"] != "N" + places[loc]["level"]
                        or sorted(item["serie"]) != refs or variable["id"] in values):
                    raise ValueError("Série incompleta ou duplicada no IBGE")
                values[variable["id"]] = item["serie"]
    variables = TABLES[table]["variables"]
    rows = []
    for (loc, code), values in series.items():
        if values.keys() != set(variables):
            raise ValueError("Coleta parcial: faltam medidas")
        for ref in refs:
            observed = [values[var][ref] for var in variables]
            # Uma cesta local sem peso nem qualquer medida não constitui um preço estável.
            if loc != "1" and categories[code]["level"] > 1 and all(v == "-" for v in observed):
                continue
            rows.append([f"{ref[:4]}-{ref[4:]}-01", loc, code, *(number(v) for v in observed)])
    return categories, rows


def collect(table, session=None, previous=None):
    session = session or requests.Session()
    session.mount("https://", HTTPAdapter(max_retries=Retry(total=3, backoff_factor=1, status_forcelist=[429, 500, 502, 503, 504])))
    summary = _fetch(session, table, HISTORY, ALL_LOCATIONS, "7169")
    locations, refs = _coverage(summary)
    _, complete_index = _block(table, summary, locations, refs)
    min_index_date = f"{refs[0][:4]}-{refs[0][4:]}-01"
    last = f"{refs[-1][:4]}-{refs[-1][4:]}-01"
    # Revalidar o histórico completo a cada nova competência. Entre divulgações,
    # duas referências de todas as localidades ficam abaixo de 100 mil valores.
    current = bool(previous and previous["locations"] == locations
                   and previous["rows"][-1][0] == last
                   and sorted(complete_index) == [r for r in previous["rows"]
                       if r[2] == "7169" and r[0] >= min_index_date]
                   and len(locations) * len(previous["categories"]) * 4 * 2 <= 100_000)
    if current:
        refs = refs[-2:]
        blocks = [(ALL_LOCATIONS, locations)]
    else:
        blocks = [(f"N{meta['level']}[{loc}]", {loc: meta}) for loc, meta in locations.items()]
    first = f"{refs[0][:4]}-{refs[0][4:]}-01"
    rows = [row for row in previous["rows"] if row[0] < first] if previous else []
    categories: dict[str, dict] = {}
    for territory, places in blocks:
        raw = _fetch(session, table, len(refs), territory)
        metadata, chunk = _block(table, raw, places, refs)
        if categories and categories != metadata:
            raise ValueError("Conjunto de categorias divergente entre localidades")
        categories = metadata
        rows.extend(chunk)
    if previous:
        categories = {**previous["categories"], **categories}
    data = _dataset(table, categories, locations, sorted(rows))
    if sorted(complete_index) != [r for r in data["rows"] if r[2] == "7169" and r[0] >= min_index_date]:
        raise ValueError("Índice geral divergente entre as consultas ao IBGE")
    levels = {(row[1], categories[row[2]]["level"]) for row in data["rows"] if row[0] == last}
    if any((loc, level) not in levels for loc in locations for level in range(5)):
        raise ValueError("Hierarquia regional incompleta")
    return data


def location_label(location):
    suffix = {"6": "Município", "7": "Região metropolitana"}.get(location.get("level"))
    return location["name"] + (f" · {suffix}" if suffix else "")


def load_detail(root: Path, table):
    data = json.loads((root / "data/inflation" / f"{table}.json").read_text())
    return validate(data)


def publish(root: Path, datasets):
    """Stage all tables before replacement; a failed collection leaves existing files intact."""
    directory = root / "data/inflation"
    prepared = {}
    hashes = {}
    for table, data in datasets.items():
        validate(data)
        if table != data["table"]:
            raise ValueError("Identificação da tabela divergente")
        old = directory / f"{table}.json"
        if old.exists():
            previous = load_detail(root, table)
            if max(r[0] for r in data["rows"]) < max(r[0] for r in previous["rows"]):
                raise ValueError("A fonte regrediu a referência publicada")
            if {**data, "created_at": previous["created_at"]} == previous:
                hashes[table] = hashlib.sha256(old.read_bytes()).hexdigest()
                continue
            incoming = {tuple(row[:3]): row for row in data["rows"]}
            for row in previous["rows"]:
                updated = incoming.get(tuple(row[:3]))
                if updated is None or any(a is not None and b is None for a, b in zip(row[3:], updated[3:])):
                    raise ValueError("A fonte suprimiu uma observação já publicada")
            del incoming
        encoded = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
        prepared[table] = encoded
        hashes[table] = hashlib.sha256(encoded).hexdigest()
    directory.mkdir(parents=True, exist_ok=True)
    for table, encoded in prepared.items():
        temporary = directory / f"{table}.tmp"
        temporary.write_bytes(encoded)
        temporary.replace(directory / f"{table}.json")
    return hashes
