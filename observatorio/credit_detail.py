"""Séries mensais de crédito livre do SGS, com uma única grade de competências."""

import json
import math
from datetime import date, datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from zoneinfo import ZoneInfo

START = date(2011, 3, 1)
BRASILIA = ZoneInfo("America/Sao_Paulo")
FILE = Path("data/extensions/credit_detail.json")
TOTALS = {"PF": 20570, "PJ": 20543}
# Segmento, modalidade, saldo, inadimplência, prazo e juros de novas concessões.
# Nenhum subtotal entra junto com seus componentes. None indica prazo não coberto.
MODALITIES = [
    dict(segment=segment, name=name, balance=balance, default=arrears, term=term, rate=rate)
    for segment, name, balance, arrears, term, rate in (
        ("PF", "Consignado", 20579, 21119, 20884, 20747),
        ("PF", "Crédito pessoal não consignado", 20574, 21114, 20879, 20742),
        ("PF", "Veículos", 20581, 21121, 20886, 20749),
        ("PF", "Aquisição de outros bens", 20582, 21122, 20887, 20750),
        ("PF", "Cartão rotativo", 20587, 21127, None, 22022),
        ("PF", "Cartão parcelado", 20588, 21128, 20892, 22023),
        ("PF", "Cheque especial", 20573, 21113, None, 20741),
        ("PJ", "Capital de giro", 20550, 21093, 20863, 20725),
        ("PJ", "Duplicatas e recebíveis", 20544, 21087, 20857, 20719),
        ("PJ", "Antecipação de faturas de cartão", 20546, 21089, 20859, 20721),
        ("PJ", "Veículos", 20553, 21096, 20864, 20728),
        ("PJ", "Aquisição de outros bens", 20554, 21097, 20865, 20729),
        ("PJ", "Conta garantida", 20551, 21094, None, 20726),
        ("PJ", "Cartão rotativo", 20561, 21104, None, 22019),
        ("PJ", "Cartão parcelado", 20562, 21105, 20872, 22020),
        ("PJ", "Financiamento a exportações", 20567, 21109, 20875, 20738),
    )
]
CODES = sorted(
    {
        *TOTALS.values(),
        *(
            code
            for row in MODALITIES
            for code in (row["balance"], row["default"], row["term"], row["rate"])
            if isinstance(code, int)
        ),
    }
)
# Cópias de segurança anteriores aos juros continuam válidas e recuperáveis.
SCHEMA = 2
WITHOUT_RATES = [{k: v for k, v in item.items() if k != "rate"} for item in MODALITIES]


def _months(first: date, last: date) -> list[str]:
    result = []
    while first <= last:
        result.append(first.isoformat())
        first = (first + timedelta(days=31)).replace(day=1)
    return result


def validate(payload: dict) -> dict:
    if (
        not isinstance(payload, dict)
        or payload.get("schema_version") not in (1, SCHEMA)
        or payload.get("modalities")
        != (MODALITIES if payload["schema_version"] == SCHEMA else WITHOUT_RATES)
        or payload.get("totals") != TOTALS
    ):
        raise ValueError("Catálogo de crédito livre inválido")
    collected = datetime.fromisoformat(str(payload.get("collected_at")))
    dates = payload.get("dates")
    if collected.tzinfo is None or not isinstance(dates, list) or not dates:
        raise ValueError("Coleta ou período ausente no crédito livre")
    end = date.fromisoformat(str(dates[-1]))
    if end >= collected.astimezone(BRASILIA).date().replace(day=1) or dates != _months(
        START, end
    ):
        raise ValueError("Competências de crédito incompletas ou fora do período")
    series = payload.get("series")
    interest = {item["rate"] for item in MODALITIES}
    codes = [code for code in CODES if payload["schema_version"] == SCHEMA or code not in interest]
    if not isinstance(series, dict) or set(series) != set(map(str, codes)):
        raise ValueError("Cobertura SGS do crédito livre incompleta")
    rates = {item["default"] for item in MODALITIES}
    for code in codes:
        values = series[str(code)]
        if not isinstance(values, list) or len(values) != len(dates):
            raise ValueError(f"Histórico incompleto na SGS {code}")
        for value in values:
            if (
                type(value) not in (int, float)
                or not math.isfinite(value)
                or value < 0
                or (code in rates and value > 100)
                # Juros anuais passam de 100%. O teto só barra erro de unidade.
                or (code in interest and not 0 < value < 2000)
            ):
                raise ValueError(f"Valor inválido na SGS {code}")
    for segment, code in TOTALS.items():
        balances = [
            series[str(m["balance"])] for m in MODALITIES if m["segment"] == segment
        ]
        for i, total in enumerate(series[str(code)]):
            if total <= 0 or sum(values[i] for values in balances) > total:
                raise ValueError(
                    f"Saldos incompatíveis com o total livre {segment} em {dates[i]}"
                )
    return payload


def load_credit_detail(root: Path) -> dict:
    return validate(json.loads((root / FILE).read_text(encoding="utf-8")))


def collect(client, collected_at: datetime) -> dict:
    """Exige os mesmos meses para todas as séries. Uma divulgação parcial aguarda a próxima coleta."""
    end = collected_at.astimezone(BRASILIA).date().replace(day=1) - timedelta(days=1)
    dates = None
    series = {}
    for code in CODES:
        monthly = {}
        for row in client.fetch(code, START, end):
            day = datetime.strptime(row["data"], "%d/%m/%Y").date()
            if day in monthly or day.day != 1 or not START <= day <= end:
                raise ValueError(f"Competência inválida ou repetida na SGS {code}")
            if not isinstance(row["valor"], str):
                raise ValueError(f"Valor inesperado na SGS {code}")
            value = float(row["valor"])
            monthly[day] = int(value) if value.is_integer() else value
        ordered = sorted(monthly)
        months = [day.isoformat() for day in ordered]
        if dates is None:
            dates = months
        if not dates or dates != months:
            raise ValueError(f"Cobertura mensal divergente na SGS {code}")
        series[str(code)] = [monthly[day] for day in ordered]
    return validate(
        dict(
            schema_version=SCHEMA,
            collected_at=collected_at.isoformat(),
            dates=dates,
            totals=TOTALS,
            modalities=MODALITIES,
            series=series,
        )
    )


def publish(root: Path, payload: dict) -> bool:
    """Substituição atômica. Revisões são aceitas, regressões e regravações vazias não."""
    validate(payload)
    target = root / FILE
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        old = load_credit_detail(root)
        if old["series"] == payload["series"]:
            return False
        if payload["dates"][-1] < old["dates"][-1] or datetime.fromisoformat(
            payload["collected_at"]
        ) < datetime.fromisoformat(old["collected_at"]):
            raise ValueError("Coleta de crédito anterior à já publicada")
    with TemporaryDirectory(dir=target.parent) as staging:
        temp = Path(staging) / target.name
        temp.write_text(
            json.dumps(
                payload, ensure_ascii=False, allow_nan=False, separators=(",", ":")
            )
            + "\n",
            encoding="utf-8",
        )
        temp.replace(target)
    return True
