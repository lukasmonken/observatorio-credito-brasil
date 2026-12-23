"""Juros médios por instituição financeira, publicados pelo Banco Central."""

from datetime import date, datetime, timedelta, timezone
import json
import math
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import quote, urlencode

from observatorio.focus_client import fetch_json

FILE = Path("data/extensions/bank_rates.json")
API = "https://olinda.bcb.gov.br/olinda/servico/taxaJuros/versao/v2/odata/"
SEGMENTS = {"PF": "PESSOA FÍSICA", "PJ": "PESSOA JURÍDICA"}
PRE, TR = " - Prefixado", " - Pós-fixado referenciado em TR"
# Identificador, segmento, frequência na fonte, nome no site e nome oficial.
# W: média de cinco dias úteis. M: média do mês.
PRODUCTS = [
    dict(id=key, segment=segment, frequency=frequency, name=name, official=official)
    for key, segment, frequency, name, official in (
        ("card_revolving", "PF", "W", "Cartão rotativo", "Cartão de crédito - rotativo total" + PRE),
        ("card_installments", "PF", "W", "Cartão parcelado", "Cartão de crédito - parcelado" + PRE),
        ("overdraft", "PF", "W", "Cheque especial", "Cheque especial" + PRE),
        ("personal", "PF", "W", "Crédito pessoal não consignado", "Crédito pessoal não consignado" + PRE),
        ("payroll_inss", "PF", "W", "Consignado · INSS", "Crédito pessoal consignado INSS" + PRE),
        ("payroll_public", "PF", "W", "Consignado · setor público", "Crédito pessoal consignado público" + PRE),
        ("payroll_private", "PF", "W", "Consignado · setor privado", "Crédito pessoal consignado privado" + PRE),
        ("vehicles", "PF", "W", "Veículos", "Aquisição de veículos" + PRE),
        ("goods", "PF", "W", "Aquisição de outros bens", "Aquisição de outros bens" + PRE),
        ("home_market", "PF", "M", "Imóveis · taxas de mercado, com TR", "Financiamento imobiliário com taxas de mercado" + TR),
        ("home_regulated", "PF", "M", "Imóveis · taxas reguladas, com TR", "Financiamento imobiliário com taxas reguladas" + TR),
        ("capital_short", "PJ", "W", "Capital de giro até 365 dias", "Capital de giro com prazo até 365 dias" + PRE),
        ("capital_long", "PJ", "W", "Capital de giro acima de 365 dias", "Capital de giro com prazo superior a 365 dias" + PRE),
        ("receivables", "PJ", "W", "Desconto de duplicatas", "Desconto de duplicatas" + PRE),
        ("card_receivables", "PJ", "W", "Antecipação de faturas de cartão", "Antecipação de faturas de cartão de crédito" + PRE),
        ("secured_account", "PJ", "W", "Conta garantida", "Conta garantida" + PRE),
        ("overdraft_business", "PJ", "W", "Cheque especial", "Cheque especial" + PRE),
    )
]


def _coherent(monthly, annual):
    """As duas taxas são publicadas com duas casas. A anual deve caber na mensal arredondada."""
    low, high = (100 * ((1 + max(0, monthly + step) / 100) ** 12 - 1) for step in (-0.0051, 0.0051))
    return low - 0.02 <= annual <= high + 0.02


def validate(payload):
    if (not isinstance(payload, dict) or payload.get("schema_version") != 1
            or [{k: v for k, v in item.items() if k != "rows"} for item in payload.get("products", [])] != PRODUCTS):
        raise ValueError("Catálogo de juros por instituição inválido")
    collected = datetime.fromisoformat(payload["collected_at"])
    start, end = (date.fromisoformat(value) for value in payload["week"])
    month = date.fromisoformat(payload["month"])
    if (collected.tzinfo is None or month.day != 1 or not 3 <= (end - start).days <= 14
            or max(end, month) > collected.date()):
        raise ValueError("Período inválido nos juros por instituição")
    banks, used = payload["banks"], set()
    if not all(isinstance(code, str) and len(code) == 8 and code.isdigit() and isinstance(name, str) and name.strip()
               for code, name in banks.items()):
        raise ValueError("Instituição inválida")
    for item in payload["products"]:
        rows = item["rows"]
        codes = [row[0] for row in rows]
        if not rows or len(set(codes)) != len(codes) or not set(codes) <= banks.keys():
            raise ValueError(f"Instituições ausentes ou repetidas: {item['name']}")
        for code, monthly, annual in rows:
            if any(type(v) not in (int, float) or not math.isfinite(v) or v < 0 for v in (monthly, annual)):
                raise ValueError(f"Taxa inválida: {item['name']}, {code}")
            if not _coherent(monthly, annual):
                raise ValueError(f"Taxas mensal e anual incompatíveis: {item['name']}, {code}")
        if rows != sorted(rows, key=lambda row: (row[2], row[0])):
            raise ValueError(f"Taxas fora de ordem: {item['name']}")
        used.update(codes)
    if used != banks.keys():
        raise ValueError("Instituição sem nenhuma taxa")
    return payload


def load_bank_rates(root):
    return validate(json.loads((Path(root) / FILE).read_text(encoding="utf-8")))


def _query(session, entity, condition):
    url = API + entity + "?" + urlencode({"$format": "json", "$filter": condition}, quote_via=quote, safe="$'")
    payload = fetch_json(session, url)
    rows = payload.get("value")
    if not isinstance(rows, list) or not rows or "@odata.nextLink" in payload:
        raise ValueError(f"Resposta vazia ou parcial em {entity}")
    return rows


def collect(session, now=None):
    now = now or datetime.now(timezone.utc)
    windows = _query(session, "ConsultaDatas", f"inicioPeriodo ge '{(now - timedelta(days=120)).date()}'")
    latest = {}
    for kind in "DM":
        periods = [(w["inicioPeriodo"], w["fimPeriodo"]) for w in windows if w["tipoModalidade"] == kind]
        if not periods:
            raise ValueError("Período mais recente não encontrado")
        latest[kind] = max(periods)
    week, month = latest["D"], latest["M"][0]
    weekly = _query(session, "TaxasJurosDiariaPorInicioPeriodo", f"InicioPeriodo eq '{week[0]}'")
    monthly = _query(session, "TaxasJurosMensalPorMes", f"anoMes eq '{month[:7]}'")
    if any((r["InicioPeriodo"], r["FimPeriodo"]) != week for r in weekly) or any(r["anoMes"] != month[:7] for r in monthly):
        raise ValueError("A fonte devolveu outro período")
    banks: dict[str, str] = {}
    products = []
    for item in PRODUCTS:
        source = [r for r in weekly if r["Segmento"] == SEGMENTS[item["segment"]]] if item["frequency"] == "W" else monthly
        rows = []
        for r in source:
            if r["Modalidade"] == item["official"]:
                banks.setdefault(r["cnpj8"], r["InstituicaoFinanceira"].strip())
                rows.append([r["cnpj8"], r["TaxaJurosAoMes"], r["TaxaJurosAoAno"]])
        products.append({**item, "rows": sorted(rows, key=lambda row: (row[2], row[0]))})
    return validate({"schema_version": 1, "collected_at": now.isoformat(), "week": list(week), "month": month,
                     "banks": dict(sorted(banks.items())), "products": products})


def publish(root, payload):
    """Substituição atômica. Recusa período anterior e queda brusca de cobertura."""
    validate(payload)
    target = Path(root) / FILE
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        old = load_bank_rates(root)
        if {**old, "collected_at": None} == {**payload, "collected_at": None}:
            return False
        if payload["week"] < old["week"] or payload["month"] < old["month"]:
            raise ValueError("Juros por instituição anteriores aos já publicados")
        before, after = (sum(len(item["rows"]) for item in data["products"]) for data in (old, payload))
        if after < before / 2:
            raise ValueError("A fonte trouxe menos da metade das taxas da coleta anterior")
    with TemporaryDirectory(dir=target.parent) as staging:
        temporary = Path(staging) / target.name
        temporary.write_text(json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n",
                             encoding="utf-8")
        temporary.replace(target)
    return True
