"""Saldo de crédito de empresas e do setor público por atividade econômica, distribuído pelo SGS."""

import json
from datetime import date, datetime
from pathlib import Path

from observatorio.monthly import check_months, fetch_months, replace

# Primeiro mês com todas as atividades. Em janeiro de 2012 faltam duas.
START = date(2012, 2, 1)
FILE = Path("data/extensions/sector_credit.json")
SERVICES, COMMERCE, TRANSPORT, GOVERNMENT = 22044, 22036, 22037, 22039


def _items(*pairs):
    return [{"code": code, "name": name} for code, name in pairs]


# Cada atividade pertence a um setor, e juntas elas somam o setor. Nomes conferidos em 24/12/2026.
SECTORS = [
    {"key": "farming", "code": 22027, "name": "Agropecuária", "activities": []},
    {"key": "industry", "code": 22043, "name": "Indústria", "activities": _items(
        (22030, "Construção"), (22034, "Energia, gás, água e esgoto"), (27743, "Alimentos"), (27744, "Açúcar"),
        (27745, "Têxtil, vestuário, couro e calçados"), (27746, "Papel e celulose"),
        (27747, "Petróleo, gás e álcool"), (27748, "Metalurgia e siderurgia"), (27749, "Mineração"),
        (27722, "Química e farmacêutica"), (27723, "Bens de capital"), (27724, "Automobilística"),
        (27725, "Obras de infraestrutura"), (27726, "Outros bens de consumo duráveis"), (27727, "Embalagens"),
        (27728, "Bens de consumo não duráveis"))},
    {"key": "commerce", "code": COMMERCE, "name": "Comércio", "activities": _items(
        (27732, "Varejo de bens não duráveis"), (27733, "Varejo de bens duráveis"), (27734, "Atacado"),
        (27735, "Veículos"), (27736, "Bens intermediários"), (27737, "Bens de capital"))},
    {"key": "transport", "code": TRANSPORT, "name": "Transportes", "activities": _items(
        (27729, "Terrestre"), (27730, "Aquaviário e aéreo"), (27731, "Dutoviário"))},
    {"key": "government", "code": GOVERNMENT, "name": "Administração pública", "activities": []},
    # A fonte não publica esta soma. São os serviços menos comércio, transportes e administração pública.
    {"key": "services", "code": None, "name": "Demais serviços", "activities": _items(
        (27738, "Serviços imobiliários"), (27739, "Informação e comunicação"),
        (27740, "Demais serviços às famílias"), (27741, "Demais serviços às empresas"),
        (27742, "Serviços financeiros"), (22041, "Outros serviços"))},
    {"key": "other", "code": 22042, "name": "Outros", "activities": []},
]
CODES = [SERVICES, *(s["code"] for s in SECTORS if s["code"]), *(a["code"] for s in SECTORS for a in s["activities"])]
# Diferença máxima entre um total e suas partes, em R$ milhões. A fonte arredonda cada série.
ROUNDING = 10


def validate(payload: dict) -> dict:
    if (not isinstance(payload, dict) or payload.get("schema_version") != 1 or payload.get("sectors") != SECTORS
            or payload.get("services") != SERVICES):
        raise ValueError("Catálogo de crédito por atividade inválido")
    check_months(payload, CODES, START, "crédito por atividade")
    series = payload["series"]
    for i, month in enumerate(payload["dates"]):
        values = {code: series[str(code)][i] for code in CODES}
        if not all(values.values()):
            raise ValueError(f"Saldo zerado no crédito por atividade em {month}")
        for sector in SECTORS:
            if not sector["activities"]:
                continue
            total = values[sector["code"]] if sector["code"] else (
                values[SERVICES] - values[COMMERCE] - values[TRANSPORT] - values[GOVERNMENT])
            if abs(total - sum(values[a["code"]] for a in sector["activities"])) > ROUNDING:
                raise ValueError(f"Atividades não somam {sector['name']} em {month}")
    return payload


def load_sector_credit(root: Path) -> dict:
    return validate(json.loads((root / FILE).read_text(encoding="utf-8")))


def collect(client, collected_at: datetime) -> dict:
    dates, series = fetch_months(client, CODES, START, collected_at)
    return validate({"schema_version": 1, "collected_at": collected_at.isoformat(), "dates": dates,
                     "services": SERVICES, "sectors": SECTORS, "series": series})


def publish(root: Path, payload: dict) -> bool:
    validate(payload)
    return replace(root / FILE, payload, load_sector_credit(root) if (root / FILE).exists() else None)
