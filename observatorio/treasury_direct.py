"""Taxas e preços do Tesouro Direto, com os títulos à venda e o histórico no fim de cada mês."""

import csv
import io
import json
import math
from datetime import UTC, date, datetime
from pathlib import Path

from observatorio.monthly import replace

FILE = Path("data/extensions/treasury_direct.json")
BASE = "https://www.tesourotransparente.gov.br/ckan/dataset/"
PRICES = BASE + "df56aa42-484a-4a59-8184-7676580c81e3/resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/precotaxatesourodireto.csv"
SALES = BASE + "f0468ecc-ae97-4287-89c2-6d8139fb4343/resource/e5f90e3a-8f8d-4895-9c56-4bb2f7877920/download/vendastesourodireto.csv"
PRICE_FIELDS = ["Tipo Titulo", "Data Vencimento", "Data Base", "Taxa Compra Manha", "Taxa Venda Manha",
                "PU Compra Manha", "PU Venda Manha", "PU Base Manha"]
SALE_FIELDS = ["Tipo Titulo", "Vencimento do Titulo", "Data de Liquidacao da Venda"]
LIMIT = 60 * 1024 * 1024
# O arquivo de vendas usa outro nome para o mesmo título.
NAMES = {"Tesouro RendA+": "Tesouro Renda+", "Tesouro Renda+ Aposentadoria Extra": "Tesouro Renda+"}
# Um título está à venda se foi vendido em algum dos últimos dias com vendas.
SALE_DAYS = 5
# Inflação implícita: um ano e meio entre os vencimentos, no máximo, e mais de um ano até cada vencimento.
# Perto do fim, a taxa reflete poucos meses e deixa de ser comparável.
PAIR_DAYS, SHORT_DAYS = 548, 365


def _iso(text: str) -> str:
    return datetime.strptime(text, "%d/%m/%Y").date().isoformat()


def _number(text: str) -> float:
    return float(text.replace(".", "").replace(",", "."))


def _read(content: bytes, fields) -> list[dict]:
    reader = csv.DictReader(io.StringIO(content.decode("utf-8-sig", errors="strict")), delimiter=";")
    if not set(fields) <= set(reader.fieldnames or []):
        raise ValueError("Colunas inesperadas no arquivo do Tesouro Direto")
    return list(reader)


def _name(text: str) -> str:
    return NAMES.get(text.strip(), text.strip())


def offered(rows: list[dict]) -> tuple[str, set[tuple[str, str]]]:
    days: dict[str, set[tuple[str, str]]] = {}
    for row in rows:
        days.setdefault(_iso(row["Data de Liquidacao da Venda"]), set()).add(
            (_name(row["Tipo Titulo"]), _iso(row["Vencimento do Titulo"])))
    recent = sorted(days)[-SALE_DAYS:]
    if not recent:
        raise ValueError("Arquivo de vendas do Tesouro Direto vazio")
    return recent[-1], set.union(*(days[d] for d in recent))


def implied(prices: list[dict], dates: dict[str, str]) -> list[list]:
    """Prefixado e IPCA+ sem juros semestrais, de vencimento parecido, no último dia com preço de cada mês."""
    last: dict[str, str] = {}
    for day in {dates[row["Data Base"]] for row in prices}:
        last[day[:7]] = max(day, last.get(day[:7], day))
    days: dict[str, dict[str, list]] = {day: {"Tesouro Prefixado": [], "Tesouro IPCA+": []} for day in last.values()}
    for row in prices:
        kinds = days.get(dates[row["Data Base"]])
        if kinds is None or row["Tipo Titulo"] not in kinds or _number(row["PU Compra Manha"]) <= 0:
            continue
        kinds[row["Tipo Titulo"]].append((dates[row["Data Vencimento"]], _number(row["Taxa Compra Manha"])))
    rows = []
    for day, kinds in sorted(days.items()):
        for maturity, rate in sorted(kinds["Tesouro Prefixado"]):
            end = date.fromisoformat(maturity)
            gaps = [(abs((date.fromisoformat(other) - end).days), other, real) for other, real in kinds["Tesouro IPCA+"]
                    if (date.fromisoformat(other) - date.fromisoformat(day)).days > SHORT_DAYS]
            if (end - date.fromisoformat(day)).days <= SHORT_DAYS or not gaps or min(gaps)[0] > PAIR_DAYS:
                continue
            _, other, real = min(gaps)
            rows.append([day, maturity, rate, other, real])
    return rows


def build(prices: list[dict], sales: list[dict], collected_at: str) -> dict:
    last = max(_iso(d) for d in {row["Data Base"] for row in prices})
    sold_until, available = offered(sales)
    if abs((date.fromisoformat(last) - date.fromisoformat(sold_until)).days) > 15:
        raise ValueError("Arquivos de preços e de vendas de datas distantes")
    dates = {text: _iso(text) for text in {row[k] for row in prices for k in ("Data Base", "Data Vencimento")}}
    current = {(row["Tipo Titulo"], row["Data Vencimento"]) for row in prices if dates[row["Data Base"]] == last}
    history: dict[tuple[str, str], dict[str, tuple]] = {}
    for row in prices:
        if (row["Tipo Titulo"], row["Data Vencimento"]) not in current:
            continue
        key, day = (_name(row["Tipo Titulo"]), dates[row["Data Vencimento"]]), dates[row["Data Base"]]
        values = tuple(_number(row[k]) for k in PRICE_FIELDS[3:7])
        # Perto do vencimento ou do pagamento de juros, a fonte pode trazer preço zero.
        if values[2] <= 0 or values[3] <= 0:
            continue
        months = history.setdefault(key, {})
        if day[:7] in months and months[day[:7]][0] == day:
            raise ValueError(f"Preço repetido em {key[0]}, {day}")
        if day[:7] not in months or months[day[:7]][0] < day:
            months[day[:7]] = (day, *values)
    titles = []
    for (kind, maturity), months in sorted(history.items()):
        rows = [months[m] for m in sorted(months)]
        if rows[-1][0] != last:
            continue
        _, buy, sell, price, resale = rows[-1]
        titles.append({"kind": kind, "maturity": maturity, "offered": (kind, maturity) in available, "buy_rate": buy,
                       "sell_rate": sell, "buy_price": price, "sell_price": resale,
                       "history": [[day, rate, value] for day, rate, _, _, value in rows]})
    priced = {(t["kind"], t["maturity"]) for t in titles}
    return validate({"schema_version": 1, "collected_at": collected_at, "date": last, "sold_until": sold_until, "titles": titles,
                     "implied": implied(prices, dates),
                     # À venda, mas sem preço no arquivo diário, como o Tesouro Reserva.
                     "unpriced": sorted([kind, maturity] for kind, maturity in available - priced if maturity > last)})


def validate(data: dict) -> dict:
    if (not isinstance(data, dict) or data.get("schema_version") != 1
            or datetime.fromisoformat(data["collected_at"]).tzinfo is None):
        raise ValueError("Identificação inválida no Tesouro Direto")
    today, titles = date.fromisoformat(data["date"]), data["titles"]
    if today > datetime.fromisoformat(data["collected_at"]).date():
        raise ValueError("Data futura no Tesouro Direto")
    keys = [(t["kind"], t["maturity"]) for t in titles]
    if len(set(keys)) != len(keys) or keys != sorted(keys) or len(titles) < 20:
        raise ValueError("Lista de títulos incompleta ou repetida no Tesouro Direto")
    sold = {t["kind"] for t in titles if t["offered"]}
    if not {"Tesouro Selic", "Tesouro Prefixado", "Tesouro IPCA+"} <= sold:
        raise ValueError("Faltam títulos à venda no Tesouro Direto")
    for t in titles:
        label, numbers = f"{t['kind']} {t['maturity']}", [t[k] for k in ("buy_rate", "sell_rate", "buy_price", "sell_price")]
        days, rows = (date.fromisoformat(t["maturity"]) - today).days, t["history"]
        if days < 0 or type(t["offered"]) is not bool or not all(type(v) in (int, float) and math.isfinite(v) for v in numbers):
            raise ValueError(f"Valor inválido em {label}")
        if not -5 < t["buy_rate"] < 40 or not 0.8 < t["buy_price"] / t["sell_price"] < 1.25:
            raise ValueError(f"Taxa ou preço fora do esperado em {label}")
        if t["kind"] == "Tesouro Prefixado" and days > 90:
            # O preço é R$ 1.000 no vencimento, trazido a hoje pela taxa.
            expected = 1000 / (1 + t["buy_rate"] / 100) ** (days / 365.25)
            if abs(t["buy_price"] / expected - 1) > 0.03:
                raise ValueError(f"Preço incompatível com a taxa em {label}")
        months = [row[0][:7] for row in rows]
        if (not rows or months != sorted(set(months)) or rows[-1] != [data["date"], t["buy_rate"], t["sell_price"]]
                or any(len(r) != 3 or not r[2] > 0 for r in rows)):
            raise ValueError(f"Histórico inválido em {label}")
    # Arquivos anteriores à inflação implícita não têm o campo.
    rows = data.get("implied", [])
    if [(r[0], r[1]) for r in rows] != sorted({(r[0], r[1]) for r in rows}):
        raise ValueError("Inflação implícita repetida ou fora de ordem")
    for day, maturity, rate, _, real in rows:
        if not day <= data["date"] or not day < maturity or not 0 < rate < 40 or not -5 < real < 25 or not -2 < 100 * ((1 + rate / 100) / (1 + real / 100) - 1) < 25:
            raise ValueError(f"Inflação implícita fora do esperado em {day}")
    return data


def load_treasury_direct(root: Path) -> dict:
    return validate(json.loads((root / FILE).read_text(encoding="utf-8")))


def _download(session, url: str) -> bytes:
    with session.get(url, timeout=(10, 90), stream=True) as response:
        response.raise_for_status()
        content = bytearray()
        for part in response.iter_content(chunk_size=1 << 18):
            content.extend(part)
            if len(content) > LIMIT:
                raise ValueError("Arquivo do Tesouro Direto acima do tamanho esperado")
    return bytes(content)


def collect(session, now=None) -> dict:
    prices, sales = (_read(_download(session, url), fields) for url, fields in ((PRICES, PRICE_FIELDS), (SALES, SALE_FIELDS)))
    return build(prices, sales, (now or datetime.now(UTC)).isoformat())


def publish(root: Path, data: dict) -> bool:
    validate(data)
    if (root / FILE).exists():
        old = load_treasury_direct(root)
        if {**old, "collected_at": None} == {**data, "collected_at": None}:
            return False
        if data["date"] < old["date"]:
            raise ValueError("Coleta anterior à já publicada")
    return replace(root / FILE, data, None)
