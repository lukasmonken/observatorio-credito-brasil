"""Juros médios de cada mês por instituição, a partir das médias de cinco dias úteis do Banco Central."""

from calendar import monthrange
from datetime import date, datetime, timezone
import json
from pathlib import Path
from urllib.parse import quote, urlencode

from observatorio.bank_rates import API, PRODUCTS, SEGMENTS, _coherent
from observatorio.credit_detail import _months
from observatorio.focus_client import fetch_json
from observatorio.monthly import replace

FILE = Path("data/extensions/bank_rates_history.json")
START = date(2018, 1, 1)
# Cada coleta relê os últimos meses já guardados. O mês em andamento muda a cada semana.
REREAD = 3
WEEKLY = {(SEGMENTS[p["segment"]], p["official"]): p["id"] for p in PRODUCTS if p["frequency"] == "W"}
MONTHLY = {p["official"]: p["id"] for p in PRODUCTS if p["frequency"] == "M"}
IDS = [p["id"] for p in PRODUCTS]
Cells = dict[tuple[str, str], dict[str, float]]  # (tipo, instituição) → mês → % ao ano


def _query(session, entity, condition, fields):
    url = API + entity + "?" + urlencode({"$format": "json", "$filter": condition, "$select": fields}, quote_via=quote, safe="$',")
    payload = fetch_json(session, url)
    rows = payload.get("value")
    if not isinstance(rows, list) or not rows or "@odata.nextLink" in payload:
        raise ValueError(f"Resposta vazia ou parcial em {entity}")
    return rows


def average(annual: list[float]) -> float:
    """Média das taxas mensais, devolvida ao ano. Uma taxa só volta igual."""
    if len(annual) == 1:
        return annual[0]
    monthly = sum((1 + rate / 100) ** (1 / 12) for rate in annual) / len(annual)
    return round(100 * (monthly ** 12 - 1), 2)


def _rate(row, seen, key):
    if key in seen:
        raise ValueError(f"Taxa repetida na fonte: {key}")
    seen.add(key)
    monthly, annual = row["TaxaJurosAoMes"], row["TaxaJurosAoAno"]
    if any(type(v) not in (int, float) or v < 0 for v in (monthly, annual)) or not _coherent(monthly, annual):
        raise ValueError(f"Taxa inválida ou incoerente na fonte: {key}")
    return annual


def _last_day(month: str) -> str:
    return f"{month[:7]}-{monthrange(int(month[:4]), int(month[5:7]))[1]}"


def validate(payload: dict) -> dict:
    if not isinstance(payload, dict) or payload.get("schema_version") != 1:
        raise ValueError("Histórico de juros por instituição inválido")
    collected = datetime.fromisoformat(str(payload.get("collected_at")))
    dates, banks, series = payload.get("dates"), payload.get("banks"), payload.get("series")
    if collected.tzinfo is None or not isinstance(dates, list) or not dates or dates != _months(START, date.fromisoformat(dates[-1])):
        raise ValueError("Meses ausentes ou fora de ordem no histórico de juros")
    complete, until = payload["complete"], payload["until"]
    if (set(complete) != {"W", "M"} or any(month not in dates[-4:] for month in complete.values())
            or not dates[-1] <= until <= min(_last_day(dates[-1]), collected.date().isoformat())
            or complete["W"] not in dates[-2:]):
        raise ValueError("Período inválido no histórico de juros")
    if not isinstance(series, dict) or list(series) != IDS or not isinstance(banks, dict):
        raise ValueError("Modalidades incompletas no histórico de juros")
    used = set()
    for item in PRODUCTS:
        cover = [0] * len(dates)
        for code, (first, *values) in series[item["id"]].items():
            if (type(first) is not int or first < 0 or not values or first + len(values) > len(dates)
                    or values[0] is None or values[-1] is None):
                raise ValueError(f"Histórico fora do período: {item['name']}, {code}")
            for i, value in enumerate(values, first):
                if value is None:
                    continue
                if type(value) not in (int, float) or not 0 <= value < 1e6:
                    raise ValueError(f"Taxa inválida: {item['name']}, {code}")
                cover[i] += 1
            used.add(code)
        if min(cover[:dates.index(complete[item["frequency"]]) + 1]) < 3:
            raise ValueError(f"Mês com poucas instituições: {item['name']}")
    if used != banks.keys() or not all(len(c) == 8 and c.isdigit() and isinstance(n, str) and n.strip() for c, n in banks.items()):
        raise ValueError("Instituição inválida no histórico de juros")
    return payload


def load_bank_rates_history(root: Path) -> dict:
    return validate(json.loads((Path(root) / FILE).read_text(encoding="utf-8")))


def _cells(payload: dict | None) -> Cells:
    return {(product, code): {payload["dates"][i]: v for i, v in enumerate(values, first) if v is not None}
            for product, banks in payload["series"].items() for code, (first, *values) in banks.items()} if payload else {}


def collect(session, now: datetime | None = None, old: dict | None = None) -> dict:
    now = now or datetime.now(timezone.utc)
    begin = max(START.isoformat(), old["dates"][-REREAD]) if old else START.isoformat()
    windows = _query(session, "ConsultaDatas", f"inicioPeriodo ge '{begin}'", "inicioPeriodo,fimPeriodo,tipoModalidade")
    # Só entram os períodos que cabem inteiros no mês.
    inside: dict[str, set] = {}
    for w in windows:
        if w["tipoModalidade"] == "D" and w["inicioPeriodo"][:7] == w["fimPeriodo"][:7]:
            inside.setdefault(w["inicioPeriodo"][:7] + "-01", set()).add((w["inicioPeriodo"], w["fimPeriodo"]))
    newest = max(w["fimPeriodo"] for w in windows if w["tipoModalidade"] == "D")
    homes = max(w["inicioPeriodo"] for w in windows if w["tipoModalidade"] == "M")
    dates = _months(START, date.fromisoformat(max(inside)))
    if [month for month in dates if month >= begin] != sorted(inside):
        raise ValueError("Mês sem nenhum período na fonte")
    cells = {key: {m: v for m, v in values.items() if m < begin} for key, values in _cells(old).items()}
    names = dict(old["banks"]) if old else {}
    fields = "InicioPeriodo,FimPeriodo,Segmento,Modalidade,InstituicaoFinanceira,cnpj8,TaxaJurosAoMes,TaxaJurosAoAno"
    for month in sorted(inside):
        rows = _query(session, "TaxasJurosDiariaPorInicioPeriodo", f"InicioPeriodo ge '{month}' and FimPeriodo le '{_last_day(month)}'", fields)
        if {(r["InicioPeriodo"], r["FimPeriodo"]) for r in rows} != inside[month]:
            raise ValueError(f"Períodos divergentes na fonte em {month[:7]}")
        seen: set = set()
        found: dict[tuple[str, str], list[float]] = {}
        for r in rows:
            product = WEEKLY.get((r["Segmento"], r["Modalidade"]))
            if product:
                found.setdefault((product, r["cnpj8"]), []).append(_rate(r, seen, (product, r["cnpj8"], r["InicioPeriodo"])))
                names[r["cnpj8"]] = r["InstituicaoFinanceira"].strip()
        for key, rates in found.items():
            cells.setdefault(key, {})[month] = average(rates)
    seen = set()
    rows = _query(session, "TaxasJurosMensalPorMes", f"anoMes ge '{begin[:7]}'", "anoMes,Modalidade,InstituicaoFinanceira,cnpj8,TaxaJurosAoMes,TaxaJurosAoAno")
    for r in sorted(rows, key=lambda row: row["anoMes"]):
        product, month = MONTHLY.get(r["Modalidade"]), r["anoMes"] + "-01"
        if product and month <= dates[-1]:
            cells.setdefault((product, r["cnpj8"]), {})[month] = _rate(r, seen, (product, r["cnpj8"], month))
            names[r["cnpj8"]] = r["InstituicaoFinanceira"].strip()
    series: dict[str, dict] = {product: {} for product in IDS}
    for (product, code), values in sorted(cells.items()):
        if values:
            first, last = dates.index(min(values)), dates.index(max(values))
            series[product][code] = [first, *(values.get(month) for month in dates[first:last + 1])]
    used = {code for banks in series.values() for code in banks}
    # O mês fecha quando a fonte já traz um período que termina no mês seguinte.
    closed = dates[-1] if newest > _last_day(dates[-1]) else dates[-2]
    return validate({"schema_version": 1, "collected_at": now.isoformat(), "dates": dates,
                     "complete": {"W": closed, "M": min(homes, dates[-1])}, "until": max(end for _, end in inside[dates[-1]]),
                     "banks": {code: names[code] for code in sorted(used)}, "series": series})


def publish(root: Path, payload: dict) -> bool:
    validate(payload)
    target = Path(root) / FILE
    old = load_bank_rates_history(root) if target.exists() else None
    if old:
        if {**old, "collected_at": None} == {**payload, "collected_at": None}:
            return False
        before, after = (sum(len(banks) for banks in data["series"].values()) for data in (old, payload))
        if payload["until"] < old["until"] or after < before * 0.95:
            raise ValueError("Histórico de juros menor que o já publicado")
        # Nome ou fechamento do mês também contam como novidade.
        if old["series"] == payload["series"]:
            old = None
    return replace(target, payload, old)
