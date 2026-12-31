"""Datas de divulgação das pesquisas do IBGE que o site acompanha."""

import json
import re
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory

from observatorio.credit_detail import BRASILIA

FILE = Path("data/extensions/ibge_calendar.json")
URL = "https://servicodados.ibge.gov.br/api/v3/calendario/"
# Produto no IBGE: chave usada no site e quantos meses cada edição cobre.
PRODUCTS = {
    9256: ("ipca", 1), 9260: ("ipca15", 1), 9171: ("unemployment", 1), 9294: ("industry", 1),
    9227: ("retail", 1), 9229: ("services", 1), 9300: ("gdp", 3), 9173: ("states", 3),
}
MONTHLY = {key for key, months in PRODUCTS.values() if months == 1}
KEYS = {key for key, _ in PRODUCTS.values()}
# Entre páginas, o IBGE troca a ordem de eventos do mesmo dia: um se repete e outro some. Uma página com tudo evita isso.
PAGE_SIZE, MAX_PAGES = 1000, 20


def window(today: date) -> tuple[date, date]:
    """Do início do mês anterior até 13 meses à frente."""
    first = today.replace(day=1)
    return (first - timedelta(days=1)).replace(day=1), date(first.year + 1, first.month, 1) + timedelta(days=31)


def _event(item: dict) -> list[str]:
    key, months = PRODUCTS[item["produto_id"]]
    day = datetime.strptime(item["data_divulgacao"], "%d/%m/%Y %H:%M:%S").date()
    reference = date(item["ano_referencia_inicio"], item["mes_referencia_inicio"], 1)
    if months == 3 and (item["ano_referencia_fim"], item["mes_referencia_fim"]) != (reference.year, reference.month + 2):
        raise ValueError(f"Trimestre inesperado na agenda do IBGE: {key} {reference}")
    return [day.isoformat(), key, reference.isoformat()]


def collect(session, now: datetime) -> dict:
    start, end = window(now.astimezone(BRASILIA).date())
    items: list[dict] = []
    for page in range(1, MAX_PAGES + 1):
        response = session.get(URL, params={"qtd": PAGE_SIZE, "page": page, "de": f"{start:%m-%d-%Y}", "ate": f"{end:%m-%d-%Y}"},
                               timeout=(10, 60))
        response.raise_for_status()
        body = response.json()
        items += body["items"]
        if page >= body["totalPages"]:
            break
    if len({item["id"] for item in items}) != body["count"]:
        raise ValueError("Agenda do IBGE incompleta")
    events = sorted({tuple(_event(item)) for item in items if item["produto_id"] in PRODUCTS})
    return validate({"schema_version": 1, "collected_at": now.astimezone(UTC).isoformat(), "events": [list(e) for e in events]})


def validate(payload: dict) -> dict:
    if not isinstance(payload, dict) or payload.get("schema_version") != 1:
        raise ValueError("Agenda do IBGE inválida")
    collected = datetime.fromisoformat(str(payload.get("collected_at")))
    events = payload.get("events")
    if collected.tzinfo is None or not isinstance(events, list) or not events:
        raise ValueError("Agenda do IBGE sem coleta ou sem datas")
    start, end = window(collected.astimezone(BRASILIA).date())
    for event in events:
        if (not isinstance(event, list) or len(event) != 3 or event[1] not in KEYS
                or not all(isinstance(d, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", d) for d in (event[0], event[2]))):
            raise ValueError("Evento inválido na agenda do IBGE")
        day, reference = date.fromisoformat(event[0]), date.fromisoformat(event[2])
        # O IPCA-15 sai dentro do próprio mês. Nenhuma pesquisa demora mais de 200 dias após o início da referência.
        if not start <= day <= end or reference.day != 1 or not timedelta(0) < day - reference <= timedelta(days=200):
            raise ValueError(f"Data fora do esperado na agenda do IBGE: {event}")
        if event[1] not in MONTHLY and reference.month % 3 != 1:
            raise ValueError(f"Trimestre inválido na agenda do IBGE: {event}")
    if events != sorted(events) or len({tuple(e) for e in events}) != len(events):
        raise ValueError("Agenda do IBGE repetida ou fora de ordem")
    if missing := MONTHLY - {event[1] for event in events}:
        raise ValueError(f"Pesquisas ausentes na agenda do IBGE: {', '.join(sorted(missing))}")
    return payload


def load_ibge_calendar(root: Path) -> dict:
    return validate(json.loads((root / FILE).read_text(encoding="utf-8")))


def publish(root: Path, payload: dict) -> bool:
    validate(payload)
    target = root / FILE
    if target.exists():
        old = load_ibge_calendar(root)
        if old["events"] == payload["events"]:
            return False
        if datetime.fromisoformat(payload["collected_at"]) < datetime.fromisoformat(old["collected_at"]):
            raise ValueError("Coleta anterior à já publicada")
    target.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=target.parent) as staging:
        temp = Path(staging) / target.name
        temp.write_text(json.dumps(payload, separators=(",", ":")) + "\n", encoding="utf-8")
        temp.replace(target)
    return True
