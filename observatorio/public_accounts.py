"""Contas do Governo Central em detalhe: tabela 1.2 do RTN e a correção pelo IPCA da tabela 1.2-A."""

import json
import math
import re
from datetime import date, datetime, timedelta
from pathlib import Path

from observatorio import treasury

FILE = Path("data/extensions/public_accounts.json")
MONTHS = ("jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez")
# Conferência do conceito de cada conta principal. As demais seguem a numeração da fonte.
MAIN = {"1": "receita total", "2": "transf. por repartição de receita", "3": "receita líquida", "4": "despesa total",
        "5": "resultado primário governo central - acima da linha", "9": "juros nominais",
        "10": "resultado nominal do governo central"}
# As mesmas contas na tabela resumida, já publicada pelo site.
SAME = {"1": "gross", "1.1": "tax", "1.2": "incentives", "1.3": "pensions", "1.4": "other_revenue", "2": "transfers",
        "3": "net", "4": "expense", "4.1": "benefits", "4.2": "payroll", "4.3": "mandatory", "4.4": "programmed", "5": "primary"}
# R$ 20 mil: soma dos arredondamentos de R$ 1 mil.
TOLERANCE = 0.02
RECENT = 60


def _name(text: str) -> str:
    """Tira a numeração das notas de rodapé, o 'd/q' e as contas entre parênteses, como (1-2)."""
    text = re.sub(r"\s+\d+/$", "", " ".join(text.split()))
    text = re.sub(r"\s*\(\d+(?: ?[-+] ?\d+)+\)$", "", text)
    return re.sub(r"^d/q ", "", text)


def _table(sheet, title: str, unit: str) -> tuple[list[str], dict[str, tuple[str, list]]]:
    if not sheet.max_row or not sheet.max_column or sheet.max_row > 1000 or sheet.max_column > 1200:
        raise ValueError(f"Dimensões inesperadas na {title}")
    dates: list[str] = []
    accounts: dict[str, tuple[str, list]] = {}
    for number, (label, *values) in enumerate(sheet.values, 1):
        text = " ".join(str(label or "").split())
        if number == 2 and not text.startswith(title) or number == 3 and not re.fullmatch(unit, text):
            raise ValueError(f"Título ou unidade inesperada na {title}")
        if text == "Discriminação":
            while values and values[-1] is None:
                values.pop()
            if dates or not values or not all(isinstance(d, date) for d in values):
                raise ValueError(f"Cabeçalho mensal inválido na {title}")
            dates = [d.strftime("%Y-%m-%d") for d in values]
        if text == "Memorando":
            break
        match = re.fullmatch(r"(\d{1,2}(?:\.\d{1,2})*)\.? ?(?:- )?(\D.*)", text)
        if not dates or not match:
            continue
        code = ".".join(str(int(part)) for part in match[1].split("."))
        if code in accounts:
            raise ValueError(f"Conta {code} repetida na {title}")
        accounts[code] = (_name(match[2]), list(values[:len(dates)]))
    if not dates or not accounts:
        raise ValueError(f"Meses ou contas ausentes na {title}")
    return dates, accounts


def parse(workbook) -> dict:
    if not {"1.2", "1.2-A"} <= set(workbook.sheetnames):
        raise ValueError("Tabelas detalhadas do RTN ausentes")
    dates, accounts = _table(workbook["1.2"], "Tabela 1.2. Resultado Primário do Governo Central - Brasil - Mensal",
                             r"R\$ Milhões - Valores Correntes")
    last = date.fromisoformat(dates[-1])
    base = rf"R\$ Milhões - Valores de {MONTHS[last.month - 1]}/{last.year} - IPCA"
    real_dates, real = _table(workbook["1.2-A"], "Tabela 1.2-A Resultado Primário do Governo Central - Brasil - Mensal", "(?i:" + base + ")")
    if dates != real_dates or accounts.keys() != real.keys() or "1" not in accounts:
        raise ValueError("Tabelas nominal e corrigida do RTN divergentes")
    for _, values in (*accounts.values(), *real.values()):
        if len(values) != len(dates) or any(v is not None and (type(v) not in (int, float) or not math.isfinite(v)) for v in values):
            raise ValueError("Valor inválido nas contas detalhadas do RTN")
    # A fonte corrige todas as contas de um mês pelo mesmo índice. A receita total nunca é zero.
    factors = [b / a if a and b else 0 for a, b in zip(accounts["1"][1], real["1"][1], strict=True)]
    for code, (_, values) in accounts.items():
        for value, factor, expected in zip(values, factors, real[code][1], strict=True):
            if (value is None) != (expected is None) or (value is not None and expected is not None and abs(value * factor - expected) > max(0.5, 1e-4 * abs(expected))):
                raise ValueError(f"Correção pelo IPCA divergente na conta {code}")
    return {"dates": dates, "factors": [round(f, 8) for f in factors],
            "accounts": [{"code": code, "name": name, "values": [None if v is None else round(v, 3) + 0 for v in values]}
                         for code, (name, values) in accounts.items()]}


def build(content: bytes, central: dict) -> dict:
    """Mesma planilha da base resumida. Os totais das duas tabelas precisam coincidir."""
    with treasury.open_workbook(content) as workbook:
        parsed = parse(workbook)
    values = {a["code"]: a["values"] for a in parsed["accounts"]}
    if parsed["dates"] != [row["date"] for row in central["rows"]]:
        raise ValueError("Meses diferentes entre as tabelas 1.1 e 1.2 do RTN")
    for code, key in SAME.items():
        if any(v is None or abs(v - row[key]) > TOLERANCE for v, row in zip(values.get(code, []), central["rows"], strict=True)):
            raise ValueError(f"Conta {code} diferente entre as tabelas 1.1 e 1.2 do RTN")
    return validate({"schema_version": 1, **{k: central[k] for k in ("source_url", "file_url", "source_updated_at", "collected_at", "sha256")}, **parsed})


def validate(data: dict) -> dict:
    if not isinstance(data, dict) or data.get("schema_version") != 1 or data["source_url"] != treasury.SOURCE_URL:
        raise ValueError("Identificação inválida nas contas detalhadas")
    collected = datetime.fromisoformat(data["collected_at"])
    if collected.utcoffset() != timedelta(0) or not re.fullmatch(r"[a-f0-9]{64}", data["sha256"]):
        raise ValueError("Data ou SHA-256 inválido nas contas detalhadas")
    datetime.fromisoformat(data["source_updated_at"])
    dates, factors = data["dates"], data["factors"]
    if (not dates or dates != [date(1997 + i // 12, i % 12 + 1, 1).isoformat() for i in range(len(dates))]
            or date.fromisoformat(dates[-1]) >= collected.date().replace(day=1)):
        raise ValueError("Calendário descontínuo nas contas detalhadas")
    if len(factors) != len(dates) or factors[-1] != 1 or any(type(f) not in (int, float) or not 0.9 < f < 20 for f in factors):
        raise ValueError("Correção pelo IPCA inválida nas contas detalhadas")
    accounts = {a["code"]: a for a in data["accounts"]}
    if len(accounts) != len(data["accounts"]) or any(accounts.get(c, {}).get("name", "").casefold() != name for c, name in MAIN.items()):
        raise ValueError("Contas principais ausentes ou repetidas")
    children: dict[str, list] = {}
    for code, account in accounts.items():
        values, parent = account["values"], code.rpartition(".")[0]
        if parent and parent not in accounts:
            raise ValueError(f"Conta {code} sem a conta de origem")
        children.setdefault(parent, []).append(values)
        # O resultado abaixo da linha e os juros saem depois. Só eles podem faltar, e só no fim.
        late = int(code.split(".")[0]) > 5
        missing = next((i for i, v in enumerate(values) if v is None), len(values))
        if (len(values) != len(dates) or missing < len(values) - (6 if late else 0) or any(v is not None for v in values[missing:])
                or any(type(v) not in (int, float) or not math.isfinite(v) for v in values[:missing])):
            raise ValueError(f"Valor inválido na conta {code}")
    # Uma única parte é um "dos quais", e não uma divisão. Nos anos antigos, a fonte nem sempre detalha.
    for code, parts in children.items():
        if not code or len(parts) == 1:
            continue
        for i in range(max(0, len(dates) - RECENT), len(dates)):
            total = accounts[code]["values"][i]
            if total is not None and abs(total - sum(p[i] for p in parts)) > TOLERANCE:
                raise ValueError(f"Partes não somam a conta {code} em {dates[i]}")
    v = {c: accounts[c]["values"] for c in MAIN}
    for i, day in enumerate(dates):
        if abs(v["1"][i] - v["2"][i] - v["3"][i]) > TOLERANCE or abs(v["3"][i] - v["4"][i] - v["5"][i]) > TOLERANCE:
            raise ValueError(f"Resultado não confere em {day}")
    return data


def load_public_accounts(root: Path) -> dict:
    return validate(json.loads((root / FILE).read_text(encoding="utf-8")))


def publish(root: Path, data: dict) -> bool:
    validate(data)
    target = root / FILE
    if target.exists():
        old = load_public_accounts(root)
        if len(data["dates"]) < len(old["dates"]) or datetime.fromisoformat(data["source_updated_at"]) < datetime.fromisoformat(old["source_updated_at"]):
            raise ValueError("A fonte das contas detalhadas regrediu a cobertura ou a versão publicada")
        if {**data, "collected_at": old["collected_at"]} == old:
            return False
    target.parent.mkdir(parents=True, exist_ok=True)
    temp = target.with_suffix(".tmp")
    try:
        temp.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n", encoding="utf-8")
        temp.replace(target)
    finally:
        temp.unlink(missing_ok=True)
    return True
