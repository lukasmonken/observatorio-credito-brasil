"""Saldo e inadimplência do crédito por estado e região, séries mensais do SGS."""

import json
import math
from datetime import date, datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory

from observatorio.credit_detail import BRASILIA, _months

START = date(2012, 1, 1)
FILE = Path("data/extensions/credit_states.json")
REGIONS = {"N": "Norte", "NE": "Nordeste", "CO": "Centro-Oeste", "SE": "Sudeste", "S": "Sul"}
STATES = [
    ("AC", "Acre", "N"), ("AL", "Alagoas", "NE"), ("AP", "Amapá", "N"), ("AM", "Amazonas", "N"),
    ("BA", "Bahia", "NE"), ("CE", "Ceará", "NE"), ("DF", "Distrito Federal", "CO"),
    ("ES", "Espírito Santo", "SE"), ("GO", "Goiás", "CO"), ("MA", "Maranhão", "NE"),
    ("MT", "Mato Grosso", "CO"), ("MS", "Mato Grosso do Sul", "CO"), ("MG", "Minas Gerais", "SE"),
    ("PA", "Pará", "N"), ("PB", "Paraíba", "NE"), ("PR", "Paraná", "S"), ("PE", "Pernambuco", "NE"),
    ("PI", "Piauí", "NE"), ("RJ", "Rio de Janeiro", "SE"), ("RN", "Rio Grande do Norte", "NE"),
    ("RS", "Rio Grande do Sul", "S"), ("RO", "Rondônia", "N"), ("RR", "Roraima", "N"),
    ("SC", "Santa Catarina", "S"), ("SP", "São Paulo", "SE"), ("SE", "Sergipe", "NE"), ("TO", "Tocantins", "N"),
]
# Primeiro código de cada bloco no SGS: saldo dos estados, saldo das regiões e
# inadimplência (estados seguidos das regiões). Os 192 nomes oficiais foram
# conferidos no serviço do SGS em 23/12/2026.
BLOCKS = {"PF": (14002, 14083, 15861), "PJ": (14029, 14088, 15893), "Total": (14056, 14093, 15925)}


def _place(index, key, name, region):
    states = index < len(STATES)
    offset = index if states else index - len(STATES)
    return {
        "id": key, "name": name, "region": region,
        "balance": {s: (b if states else r) + offset for s, (b, r, _) in BLOCKS.items()},
        "default": {s: d + index for s, (_, _, d) in BLOCKS.items()},
    }


# As siglas do Sudeste e de Sergipe coincidem. Regiões usam prefixo próprio.
PLACES = [_place(i, *item) for i, item in enumerate(
    [*STATES, *(("R-" + key, name, None) for key, name in REGIONS.items())])]
CODES = sorted(code for p in PLACES for kind in ("balance", "default") for code in p[kind].values())
REGION_TOTALS = [p["balance"]["Total"] for p in PLACES if p["region"] is None]


def validate(payload: dict) -> dict:
    if not isinstance(payload, dict) or payload.get("schema_version") != 1 or payload.get("places") != PLACES:
        raise ValueError("Catálogo de crédito por estado inválido")
    collected = datetime.fromisoformat(str(payload.get("collected_at")))
    dates = payload.get("dates")
    if collected.tzinfo is None or not isinstance(dates, list) or not dates:
        raise ValueError("Coleta ou período ausente no crédito por estado")
    end = date.fromisoformat(str(dates[-1]))
    if end >= collected.astimezone(BRASILIA).date().replace(day=1) or dates != _months(START, end):
        raise ValueError("Competências incompletas ou fora do período no crédito por estado")
    series = payload.get("series")
    if not isinstance(series, dict) or set(series) != set(map(str, CODES)):
        raise ValueError("Cobertura SGS do crédito por estado incompleta")
    rates = {code for p in PLACES for code in p["default"].values()}
    for code in CODES:
        values = series[str(code)]
        if not isinstance(values, list) or len(values) != len(dates):
            raise ValueError(f"Histórico incompleto na SGS {code}")
        for value in values:
            if (type(value) not in (int, float) or not math.isfinite(value) or value < 0
                    or (value > 100 if code in rates else value == 0)):
                raise ValueError(f"Valor inválido na SGS {code}")
    _check_sums(series, dates)
    return payload


def _check_sums(series, dates):
    """Famílias + empresas = total, e estados = região. As tolerâncias cobrem o arredondamento da fonte."""
    for i, month in enumerate(dates):
        for p in PLACES:
            pf, pj, total = (series[str(p["balance"][s])][i] for s in BLOCKS)
            if abs(pf + pj - total) > 2:
                raise ValueError(f"Famílias e empresas não somam o total em {p['name']}, {month}")
        for region in PLACES[len(STATES):]:
            members = [p for p in PLACES if p["region"] == region["id"][2:]]
            for s in BLOCKS:
                balances = [series[str(p["balance"][s])][i] for p in members]
                rates = [series[str(p["default"][s])][i] for p in members]
                average = sum(b * r for b, r in zip(balances, rates, strict=True)) / sum(balances)
                if (abs(sum(balances) - series[str(region["balance"][s])][i]) > len(members)
                        or abs(average - series[str(region["default"][s])][i]) > 0.02):
                    raise ValueError(f"Estados incompatíveis com a região {region['name']} em {month}")


def load_credit_states(root: Path) -> dict:
    return validate(json.loads((root / FILE).read_text(encoding="utf-8")))


def collect(client, collected_at: datetime) -> dict:
    """Exige os mesmos meses em todas as séries. Uma divulgação parcial aguarda a próxima coleta."""
    end = collected_at.astimezone(BRASILIA).date().replace(day=1) - timedelta(days=1)
    dates: list[str] = []
    series = {}
    for code in CODES:
        monthly = {}
        for row in client.fetch(code, START, end):
            day = datetime.strptime(row["data"], "%d/%m/%Y").date()
            if day in monthly or day.day != 1 or not START <= day <= end or not isinstance(row["valor"], str):
                raise ValueError(f"Observação inválida ou repetida na SGS {code}")
            value = float(row["valor"])
            monthly[day] = int(value) if value.is_integer() else value
        months = [day.isoformat() for day in sorted(monthly)]
        dates = dates or months
        if not dates or dates != months:
            raise ValueError(f"Cobertura mensal divergente na SGS {code}")
        series[str(code)] = [monthly[day] for day in sorted(monthly)]
    return validate({"schema_version": 1, "collected_at": collected_at.isoformat(), "dates": dates,
                     "places": PLACES, "series": series})


def publish(root: Path, payload: dict) -> bool:
    """Substituição atômica. Revisões são aceitas, regressões e regravações vazias não."""
    validate(payload)
    target = root / FILE
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        old = load_credit_states(root)
        if old["series"] == payload["series"]:
            return False
        if (payload["dates"][-1] < old["dates"][-1]
                or datetime.fromisoformat(payload["collected_at"]) < datetime.fromisoformat(old["collected_at"])):
            raise ValueError("Coleta por estado anterior à já publicada")
    with TemporaryDirectory(dir=target.parent) as staging:
        temp = Path(staging) / target.name
        temp.write_text(json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n",
                        encoding="utf-8")
        temp.replace(target)
    return True
