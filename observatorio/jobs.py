"""Empregos com carteira assinada por setor. Novo Caged, distribuído pelo SGS."""

import json
from datetime import date, datetime
from pathlib import Path

from observatorio.monthly import check_months, fetch_months, replace

# Primeiro mês do Novo Caged. O estoque anterior usa outra forma de coleta.
START = date(2020, 1, 1)
FILE = Path("data/extensions/jobs.json")
TOTAL, SERVICES = 28763, 28772
# Setores que, juntos, formam o total. Nomes oficiais conferidos em 23/12/2026.
SECTORS = [
    {"code": code, "name": name} for code, name in (
        (28764, "Agropecuária"), (28765, "Indústrias extrativas"), (28766, "Indústrias de transformação"),
        (28767, "Eletricidade, gás, água e esgoto"), (28770, "Construção"), (28771, "Comércio"),
        (SERVICES, "Serviços"),
    )
]
# Parte dos Serviços. A fonte não distribui todas as atividades, então a soma fica abaixo do setor.
ACTIVITIES = [
    {"code": code, "name": name} for code, name in (
        (28773, "Transporte, armazenamento e correio"), (28774, "Alojamento e alimentação"),
        (28775, "Informação e comunicação"), (28776, "Atividades financeiras e seguros"),
        (28777, "Atividades imobiliárias"), (28778, "Atividades profissionais, científicas e técnicas"),
        (28779, "Atividades administrativas e serviços complementares"),
        (28780, "Administração pública, defesa e seguridade social"), (28781, "Educação"),
        (28782, "Saúde e serviços sociais"), (28783, "Outras atividades de serviços"),
    )
]
CODES = [TOTAL, *(item["code"] for item in [*SECTORS, *ACTIVITIES])]


def validate(payload: dict) -> dict:
    if (not isinstance(payload, dict) or payload.get("schema_version") != 1 or payload.get("total") != TOTAL
            or payload.get("sectors") != SECTORS or payload.get("activities") != ACTIVITIES):
        raise ValueError("Catálogo de empregos formais inválido")
    check_months(payload, CODES, START, "empregos formais")
    series = payload["series"]
    for i, month in enumerate(payload["dates"]):
        values = {code: series[str(code)][i] for code in CODES}
        if any(type(value) is not int or value == 0 for value in values.values()):
            raise ValueError(f"Estoque de empregos inválido em {month}")
        # Poucos vínculos ficam sem setor identificado na fonte.
        if abs(values[TOTAL] - sum(values[item["code"]] for item in SECTORS)) > 1000:
            raise ValueError(f"Setores não somam o total de empregos em {month}")
        if sum(values[item["code"]] for item in ACTIVITIES) > values[SERVICES]:
            raise ValueError(f"Atividades superam o setor de serviços em {month}")
    return payload


def load_jobs(root: Path) -> dict:
    return validate(json.loads((root / FILE).read_text(encoding="utf-8")))


def collect(client, collected_at: datetime) -> dict:
    dates, series = fetch_months(client, CODES, START, collected_at)
    return validate({"schema_version": 1, "collected_at": collected_at.isoformat(), "dates": dates, "total": TOTAL,
                     "sectors": SECTORS, "activities": ACTIVITIES, "series": series})


def publish(root: Path, payload: dict) -> bool:
    validate(payload)
    return replace(root / FILE, payload, load_jobs(root) if (root / FILE).exists() else None)
