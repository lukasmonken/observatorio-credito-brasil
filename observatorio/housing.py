"""Imóveis e construção. Séries mensais de anúncios, custos e financiamento."""

from datetime import date, datetime, timezone
from hashlib import sha256
from io import BytesIO
import json
import logging
import math
from pathlib import Path
import re
from tempfile import NamedTemporaryFile
from zipfile import ZipFile

import openpyxl
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

TARGET = Path("data/extensions/housing.json")
START = "2022-01-01"
INDEX = "Índice FipeZAP"
# A Fipe pode deixar de acompanhar uma cidade. Mais do que isso, ou a falta da maior delas, indica planilha com problema.
MAX_CITIES_LEFT, REQUIRED = 3, {INDEX, "São Paulo"}
FIPE = "https://downloads.fipe.org.br/indices/fipezap/fipezap-serieshistoricas.xlsx"
SINAPI = "https://servicodados.ibge.gov.br/api/v3/agregados/2296"
SIDRA = "https://apisidra.ibge.gov.br/values/t/2296"
CODES = ("20704", "20774")
VARIABLES = {"48": "Reais", "2119": "Reais", "2120": "Reais", "1196": "%", "1198": "%"}
# Colunas de total na planilha da Fipe (base zero) e coluna de preço no Resumo.
SEGMENTS = {
    "sale": (2, 7, 12, 17, 6),
    "rent": (22, 27, 32, 37, 10),
    "business-sale": (47, 48, 49, 50, 16),
    "business-rent": (51, 52, 53, 54, 20),
}


def source_urls(year: int, *, sidra: bool = False) -> dict:
    # A API utiliza períodos relativos. Manter o início de 2022 nas próximas coletas.
    periods = (year - 2021) * 12
    if sidra:
        sinapi = f"{SIDRA}/n1/all/n3/all/v/{','.join(VARIABLES)}/p/last%20{periods}"
    else:
        variables = "%7C".join(VARIABLES)
        sinapi = f"{SINAPI}/periodos/-{periods}/variaveis/{variables}?localidades=N1%5Ball%5D%7CN3%5Ball%5D"
    return {
        "fipe": FIPE,
        "sinapi": sinapi,
        **{
            c: f"https://api.bcb.gov.br/dados/serie/bcdata.sgs.{c}/dados?formato=json"
            for c in CODES
        },
    }


def _number(value):
    if type(value) not in (int, float) or not math.isfinite(value):
        raise ValueError("Número ausente ou inválido no painel de imóveis")
    return value


def _date(value):
    if not isinstance(value, datetime) or value.day != 1:
        raise ValueError("Referência inesperada na planilha FipeZAP")
    return value.date().isoformat()


def parse_fipe(content: bytes) -> dict:
    """Ler valores publicados e conferir cada último preço com a aba Resumo."""
    with ZipFile(BytesIO(content)) as archive:
        if sum(f.file_size for f in archive.infolist()) > 100 * 1024**2:
            raise ValueError("Arquivo FipeZAP muito grande")
    book = openpyxl.load_workbook(
        BytesIO(content), read_only=True, data_only=True, keep_links=False
    )
    prices: dict[str, dict] = {key: {} for key in SEGMENTS}
    try:
        if "Resumo" not in book or INDEX not in book:
            raise ValueError("Abas da FipeZAP ausentes")
        summary = book["Resumo"]
        dates, *rows = summary.iter_rows(
            min_row=6, max_col=21, max_row=200, values_only=True
        )
        cities = [r[0] for r in rows if r[0]]
        if set(cities) != set(book.sheetnames) - {"Resumo", "Aux"} or len(
            set(cities)
        ) != len(cities):
            raise ValueError("Cidades da FipeZAP divergentes do Resumo")
        for summary_row in rows:
            city = summary_row[0]
            if not city:
                continue
            sheet = book[city]
            if sheet.max_row > 1000 or sheet.max_column != 56:
                raise ValueError(f"Dimensões inesperadas da aba {city}")
            area, operation, titles, totals, *observations = sheet.iter_rows(
                values_only=True
            )
            if area[1] != city or totals[1] != "Data":
                raise ValueError("Identificação da aba FipeZAP divergente")
            for key, (idx, mom, yoy, price, check) in SEGMENTS.items():
                if (
                    area[idx]
                    != (
                        "Imóveis comerciais"
                        if key.startswith("business")
                        else "Imóveis residenciais"
                    )
                    or operation[idx].lower().removeprefix("preços de ")
                    != ("venda" if key.endswith("sale") else "locação")
                    or [titles[j] for j in (idx, mom, yoy, price)]
                    != [
                        "Número-Índice",
                        "Var. mensal (%)",
                        "Var. em 12 meses (%)",
                        "Preço médio (R$/m²)",
                    ]
                    or any(totals[j] != "Total" for j in (idx, mom, yoy, price))
                ):
                    raise ValueError(f"Colunas da FipeZAP alteradas em {city}")
                series = []
                for row in observations:
                    if row[price] in (None, "."):
                        continue
                    ref = _date(row[1])
                    if ref < START:
                        continue
                    # A planilha usa frações nas variações, inclusive as negativas.
                    annual = (
                        None if row[yoy] == "." else round(_number(row[yoy]) * 100, 2)
                    )
                    series.append(
                        [
                            ref,
                            round(_number(row[price]), 2),
                            round(_number(row[mom]) * 100, 2),
                            annual,
                        ]
                    )
                if series:
                    if series[-1][:2] != [
                        _date(dates[check]),
                        round(_number(summary_row[check]), 2),
                    ]:
                        raise ValueError(
                            f"Último preço da FipeZAP diverge do Resumo em {city}"
                        )
                    prices[key][city] = series
                elif type(summary_row[check]) in (int, float):
                    raise ValueError(f"Histórico FipeZAP ausente em {city}")
    finally:
        book.close()
    return prices


def parse_sidra(content: bytes) -> dict:
    """A mesma tabela 2296 em formato de células da API SIDRA."""
    header, *cells = json.loads(content)
    if header["D2N"] != "Variável" or header["D3N"] != "Mês":
        raise ValueError("Dimensões do SINAPI inesperadas no SIDRA")
    values: dict[str, dict] = {}
    for cell in cells:
        code, name, month = cell["D2C"], cell["D1N"], cell["D3C"]
        if code not in VARIABLES or cell["MN"] != VARIABLES[code]:
            raise ValueError("Variável ou unidade do SINAPI inválida")
        if cell["NC"] != ("1" if name == "Brasil" else "3"):
            raise ValueError("Território do SINAPI inválido")
        if not re.fullmatch(r"[0-9]{6}", month):
            raise ValueError("Referência do SINAPI inválida")
        if month < "202201":
            continue
        ref = datetime.strptime(month, "%Y%m").date().isoformat()
        series = values.setdefault(code, {}).setdefault(name, {})
        if ref in series:
            raise ValueError("Célula do SINAPI repetida no SIDRA")
        series[ref] = float(cell["V"])
    return _sinapi_rows(values)


def parse_sinapi(content: bytes) -> dict:
    values: dict[str, dict] = {}
    for var in json.loads(content):
        code = var["id"]
        if code in values or code not in VARIABLES or var["unidade"] != VARIABLES[code]:
            raise ValueError("Variável ou unidade do SINAPI inválida")
        (result,) = var["resultados"]
        places: dict[str, dict] = {}
        for area in result["series"]:
            place = area["localidade"]
            name = place["nome"]
            if (
                place["nivel"]["id"] != ("N1" if name == "Brasil" else "N3")
                or name in places
            ):
                raise ValueError("Território do SINAPI inválido")
            places[name] = {
                datetime.strptime(k, "%Y%m").date().isoformat(): float(v)
                for k, v in area["serie"].items()
                if k >= "202201"
            }
        values[code] = places
    return _sinapi_rows(values)


def _sinapi_rows(values: dict) -> dict:
    if values.keys() != VARIABLES.keys():
        raise ValueError("Variáveis incompletas do SINAPI")
    total = values["48"]
    if any(areas.keys() != total.keys() for areas in values.values()):
        raise ValueError("Coberturas do SINAPI divergentes")
    dates = sorted(total["Brasil"])
    if any(
        sorted(series) != dates
        for areas in values.values()
        for series in areas.values()
    ):
        raise ValueError("Calendários do SINAPI divergentes")
    return {
        area: [[d, *(values[k][area][d] for k in VARIABLES)] for d in dates]
        for area in total
    }


def parse_loans(raw: dict) -> list:
    series = []
    for code in CODES:
        values = {}
        for row in json.loads(raw[code]):
            ref = datetime.strptime(row["data"], "%d/%m/%Y").date().isoformat()
            if ref in values:
                raise ValueError(f"Referência repetida na série {code}")
            if ref >= START:
                values[ref] = float(row["valor"])
        series.append(values)
    amount, rate = series
    if amount.keys() != rate.keys():
        raise ValueError("Meses divergentes entre concessões e juros imobiliários")
    return [[d, amount[d], rate[d]] for d in sorted(amount)]


def _series(data):
    for segment, cities in data["prices"].items():
        if INDEX not in cities or len(cities) < 2:
            raise ValueError("Cobertura da FipeZAP incompleta")
        for city, rows in cities.items():
            yield ("prices", segment, city), rows
    for area, rows in data["costs"].items():
        yield ("costs", area), rows
    yield ("loans",), data["loans"]


def validate(data: dict) -> dict:
    if data.get("version") != 1 or data["prices"].keys() != SEGMENTS.keys():
        raise ValueError("Formato de habitação desconhecido")
    stamp = datetime.fromisoformat(data["collected_at"])
    if stamp.tzinfo is None or stamp > datetime.now(timezone.utc):
        raise ValueError("Data de coleta inválida")
    sidra = data["sources"].get("sinapi", {}).get("url") == source_urls(stamp.year, sidra=True)["sinapi"]
    urls = source_urls(stamp.year, sidra=sidra)
    if data["sources"].keys() != urls.keys() or any(
        s["url"] != urls[key] or not re.fullmatch("[a-f0-9]{64}", s["sha256"])
        for key, s in data["sources"].items()
    ):
        raise ValueError("Origem dos dados de habitação inválida")
    if len(data["costs"]) != 28 or "Brasil" not in data["costs"]:
        raise ValueError("O SINAPI deve incluir Brasil e 27 UFs")
    last: dict[tuple, str] = {}
    for path, rows in _series(data):
        kind = path[0]
        if (
            not rows
            or rows[0][0] < START
            or rows[-1][0] >= stamp.date().replace(day=1).isoformat()
        ):
            raise ValueError(f"Período inválido em {path}")
        if kind != "prices" or path[-1] == INDEX:
            if rows[0][0] != START:
                raise ValueError(f"Início incompleto em {path}")
        if last.setdefault(path[:-1], rows[-1][0]) != rows[-1][0]:
            raise ValueError(f"Datas finais divergentes em {path}")
        previous = None
        for i, row in enumerate(rows):
            ref = date.fromisoformat(row[0])
            month = ref.year * 12 + ref.month
            if (
                ref.day != 1
                or ref.isoformat() != row[0]
                or (previous and month != previous + 1)
            ):
                raise ValueError(f"Calendário descontínuo em {path}")
            previous = month
            if (
                len(row) != {"prices": 4, "costs": 6, "loans": 3}[kind]
                or _number(row[1]) <= 0
            ):
                raise ValueError(f"Observação inválida em {path}")
            # Cidades recém-incorporadas ainda podem não ter comparação anual.
            incomplete = kind == "prices" and row[-1] is None and i < 12
            numbers = [_number(n) for n in (row[1:-1] if incomplete else row[1:])]
            if kind == "costs":
                cost, materials, labor = numbers[:3]
                if min(materials, labor) <= 0 or abs(materials + labor - cost) > 0.011:
                    raise ValueError(f"Componentes divergentes no SINAPI em {path}")
            if kind == "loans" and not 0 <= numbers[1] < 100:
                raise ValueError("Taxa de juros imobiliária inválida")
            if (
                kind != "loans"
                and min(numbers[3:] if kind == "costs" else numbers[1:]) <= -100
            ):
                raise ValueError("Variação de preços inválida")
    return data


def load_housing(root: Path) -> dict:
    return validate(json.loads((root / TARGET).read_text(encoding="utf-8")))


def _fetch(session, url):
    with session.get(
        url, timeout=(10, 45), stream=True, allow_redirects=False
    ) as response:
        response.raise_for_status()
        if response.status_code != 200:
            raise ValueError("Resposta inesperada na coleta de imóveis")
        content = bytearray()
        for block in response.iter_content(65536):
            content.extend(block)
            if len(content) > 12 * 1024**2:
                raise ValueError("Resposta de habitação muito grande")
        return bytes(content)


def collect(raw_dir: Path | None = None) -> dict:
    stamp = datetime.now(timezone.utc)
    urls = source_urls(stamp.year)
    retry = Retry(
        total=2,
        backoff_factor=1,
        status_forcelist=[429, 500, 502, 503, 504],
        retry_after_max=30,
    )
    with requests.Session() as session:
        session.headers["User-Agent"] = (
            "ObservatorioBrasil/1.0 (+https://lukasmonken.github.io/observatorio-credito-brasil/)"
        )
        session.mount("https://", HTTPAdapter(max_retries=retry))
        # Com datas, o Banco Central não devolve uma edição antiga da série. O endereço publicado continua sem elas.
        dates = f"&dataInicial={START[8:]}/{START[5:7]}/{START[:4]}&dataFinal={stamp:%d/%m/%Y}"
        raw = {k: _fetch(session, url + dates if k in CODES else url) for k, url in urls.items() if k != "sinapi"}
        try:
            raw["sinapi"] = _fetch(session, urls["sinapi"])
            parse_costs = parse_sinapi
        except requests.RequestException as exc:
            # A rota secundária é pública e contém a mesma tabela e medidas.
            # Um erro de validação dos dados deve interromper a coleta.
            if exc.response is not None and exc.response.status_code not in {
                403, 408, 429, 500, 502, 503, 504
            }:
                raise
            logging.getLogger(__name__).warning("Agregados indisponível. Consultando o SINAPI no SIDRA.")
            urls = source_urls(stamp.year, sidra=True)
            raw["sinapi"] = _fetch(session, urls["sinapi"])
            parse_costs = parse_sidra
    sources = {
        k: {"url": urls[k], "sha256": sha256(v).hexdigest()} for k, v in raw.items()
    }
    if raw_dir:
        raw_dir.mkdir(parents=True, exist_ok=True)
        for k, v in raw.items():
            suffix = "xlsx" if k == "fipe" else "json"
            (raw_dir / f"{k}-{sources[k]['sha256']}.{suffix}").write_bytes(v)
    return validate(
        {
            "version": 1,
            "collected_at": stamp.isoformat(),
            "sources": sources,
            "prices": parse_fipe(raw["fipe"]),
            "costs": parse_costs(raw["sinapi"]),
            "loans": parse_loans(raw),
        }
    )


def publish(root: Path, data: dict) -> bool:
    validate(data)
    target = root / TARGET
    if target.exists():
        old = load_housing(root)
        if all(data[k] == old[k] for k in ("prices", "costs", "loans")):
            return False
        current = dict(_series(data))
        gone = {path[-1] for path, _ in _series(old) if path[0] == "prices" and path not in current}
        if len(gone) > MAX_CITIES_LEFT or gone & REQUIRED:
            raise ValueError(f"A fonte regrediu a cobertura de cidades: {sorted(gone)}")
        if gone:
            logging.getLogger(__name__).warning("Cidades retiradas pela FipeZAP: %s.", ", ".join(sorted(gone)))
        for path, rows in _series(old):
            new = current.get(path)
            if not new and path[0] == "prices":
                continue
            if not new or new[0][0] > rows[0][0] or new[-1][0] < rows[-1][0]:
                raise ValueError(f"A fonte regrediu a cobertura de {path}")
        if datetime.fromisoformat(data["collected_at"]) < datetime.fromisoformat(
            old["collected_at"]
        ):
            raise ValueError("Coleta de imóveis anterior à publicada")
    target.parent.mkdir(parents=True, exist_ok=True)
    handle = NamedTemporaryFile(
        mode="w", dir=target.parent, encoding="utf-8", delete=False
    )
    path = Path(handle.name)
    try:
        with handle:
            json.dump(
                data, handle, ensure_ascii=False, allow_nan=False, separators=(",", ":")
            )
            handle.write("\n")
        path.replace(target)
    finally:
        path.unlink(missing_ok=True)
    return True
