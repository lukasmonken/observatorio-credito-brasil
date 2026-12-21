"""Cenário Focus de 12 meses completos. Nenhum juro realizado entra na projeção."""

from datetime import date, datetime, timedelta, timezone
import json
from math import expm1, fsum, isfinite, log1p
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import quote, urlencode

import requests

from .credit_calendar import is_business_day
from .focus_client import START_YEAR, fetch_expectations, fetch_json

TARGET = Path("data/focus/expectations.json")
HISTORY = "https://www.bcb.gov.br/api/servico/sitebcb/historicotaxasjuros"
CALENDAR = "https://www.bcb.gov.br/api/servico/sitebcb/calendario/anual?"
DAY = timedelta(days=1)


def month(day, offset=0):
    year, m = divmod(day.year * 12 + day.month - 1 + offset, 12)
    return date(year, m + 1, 1)


def agenda(session, year):
    query = urlencode({
        "inicioAgenda": f"'{year}-01-01'", "fimAgenda": f"'{year}-12-31'",
        "lista": "Reuniões do Copom",
    }, quote_via=quote)
    events = fetch_json(session, CALENDAR + query)["conteudo"]
    dates = sorted(
        date.fromisoformat(e["dataEvento"][:10]) for e in events
        if e["evento"] == "Reunião do Copom"
    )
    if (len(dates) != 16 or len(set(dates)) != 16
            or any(d.year != year for d in dates)
            or any(b - a != DAY for a, b in zip(dates[::2], dates[1::2]))):
        raise ValueError(f"Agenda do Copom incompleta ou ambígua em {year}")
    return dates[1::2]  # Decisão no segundo dia da reunião.


def _check_calendar(calendar, first, last):
    if set(calendar) != {str(y) for y in range(first, last + 1)}:
        raise ValueError("Calendário do Copom sem todos os anos necessários")
    for year, dates in calendar.items():
        if (len(dates) != 8 or dates != sorted(set(dates))
                or any(date.fromisoformat(d).year != int(year) for d in dates)):
            raise ValueError(f"Esperadas oito decisões ordinárias em {year}")


def _calendar_end(observed):
    # Critério conservador para o início de uso da agenda seguinte.
    return observed.year + int(observed.month > (10 if observed.year < 2012 else 6))


def meetings(observed, calendar):
    """Associa R1 a R8 à data de decisão. O corte do Focus antecede a decisão do dia."""
    end = month(observed, 13)
    for year in range(observed.year, end.year + 1):
        if date(year, 1, 1) >= end:
            break
        estimated = year > _calendar_end(observed)
        for n, stamp in enumerate(calendar[str(year - int(estimated))], 1):
            day = date.fromisoformat(stamp)
            if estimated:
                day += timedelta(weeks=52)
            if observed <= day < end - DAY:
                yield f"R{n}/{year}", day, estimated


def _rate(value):
    if type(value) not in (int, float) or not isfinite(value) or value <= -100:
        raise ValueError("Projeção inválida no Focus")
    return value


def project(row, calendar):
    observed = date.fromisoformat(row["survey_date"])
    start, stop = month(observed, 1), month(observed, 13)
    months = [month(start, i).isoformat() for i in range(12)]
    decisions = list(meetings(observed, calendar))
    if set(row["ipca"]) != set(months) or set(row["selic"]) != {m[0] for m in decisions}:
        raise ValueError(f"Janela incompleta do Focus em {observed}")
    prices = [_rate(row["ipca"][m]) for m in months]
    path = [(key, d, _rate(row["selic"][key]), est) for key, d, est in decisions]
    # As decisões posteriores à pesquisa e anteriores à janela também podem
    # determinar a taxa de partida. A nova taxa vale a partir do dia seguinte.
    rate, index, workdays = _rate(row["initial_target"]), 0, 0
    logs = []
    last_known_year = _calendar_end(observed)
    closing_targets: dict[tuple[int, int], tuple[float, bool]] = {}
    day = start
    while day < stop:
        while index < len(path) and path[index][1] < day:
            rate = path[index][2]
            index += 1
        if is_business_day(day):
            # Conservar a taxa projetada no último dia útil de cada mês.
            # Uma decisão no próprio fechamento só vale no mês seguinte.
            closing_targets[day.year, day.month] = (rate, day.year > last_known_year)
            logs.append(log1p(rate / 100) / 252)
            workdays += 1
        day += DAY
    nominal_log = fsum(logs)
    inflation_log = fsum(log1p(v / 100) for v in prices)
    return {
        "date": month(observed).isoformat(), "survey_date": observed.isoformat(),
        "window_start": start.isoformat(), "window_end": (stop - DAY).isoformat(),
        "initial_target": row["initial_target"], "business_days": workdays,
        "estimated_calendar": any(item[3] for item in path),
        "nominal": 100 * expm1(nominal_log), "ipca": 100 * expm1(inflation_log),
        "real_rate": 100 * expm1(nominal_log - inflation_log),
        "meetings": [[key, d.isoformat(), rate, est] for key, d, rate, est in path],
        "closing_targets": list(closing_targets.values()),
        "prices": prices,
    }


def build_inputs(selic, ipca, history, schedules, as_of):
    if not selic or not ipca or max(selic) != max(ipca) or max(selic) > as_of:
        raise ValueError("As datas mais recentes do IPCA e da Selic não coincidem")
    latest = {month(d): d for d in sorted(selic.keys() & ipca.keys())}
    if len(latest) < 12 or (as_of - max(selic)).days > 15:
        raise ValueError("Histórico Focus incompleto ou desatualizado")
    last = max(selic)
    last_year = _calendar_end(last)
    decisions = {}
    calendar: dict[str, list[str]] = {}
    for item in history:
        day = date.fromisoformat(item["DataReuniaoCopom"][:10])
        if day.year < START_YEAR - 1 or day > as_of:
            continue
        since = date.fromisoformat(item["DataInicioVigencia"][:10])
        if since in decisions or since <= day:
            raise ValueError("Vigência da meta Selic inconsistente")
        decisions[since] = _rate(item["MetaSelic"])
        if not item["ReuniaoExtraordinaria"] and START_YEAR <= day.year <= last_year:
            calendar.setdefault(str(day.year), []).append(day.isoformat())
    for year, dates in schedules.items():
        if year > last_year:
            continue
        stamps = [d.isoformat() for d in dates]
        if sorted(calendar.get(str(year), [])) != [d for d in stamps if d < as_of.isoformat()]:
            # O histórico pode ou não conter uma decisão do próprio dia da coleta.
            if sorted(calendar.get(str(year), [])) != [d for d in stamps if d <= as_of.isoformat()]:
                raise ValueError("Agenda e histórico do Copom divergem")
        calendar[str(year)] = stamps
    calendar = {y: sorted(v) for y, v in sorted(calendar.items())}
    _check_calendar(calendar, START_YEAR, last_year)
    rows = []
    for d in latest.values():
        periods = [month(d, i).isoformat() for i in range(1, 13)]
        active = max((start for start in decisions if start <= d), default=None)
        if active is None:
            raise ValueError(f"Meta Selic inicial indisponível em {d}")
        try:
            rows.append({
                "survey_date": d.isoformat(),
                "initial_target": decisions[active],
                "selic": {k: selic[d][k] for k, _, _ in meetings(d, calendar)},
                "ipca": {k: ipca[d][k] for k in periods},
            })
        except KeyError as exc:
            raise ValueError(f"Janela incompleta em {d}: {exc}") from exc
    return {"base": 0, "calendar": calendar, "rows": rows}


def collect(as_of):
    with requests.Session() as session:
        selic, ipca = fetch_expectations(session, as_of)
        history = fetch_json(session, HISTORY)["conteudo"]
        latest = max(selic)
        schedules = {y: agenda(session, y) for y in range(latest.year, _calendar_end(latest) + 1)}
    return build_inputs(selic, ipca, history, schedules, as_of)


def validate(data):
    if type(data.get("base")) is not int or data["base"] != 0 or not data.get("rows"):
        raise ValueError("Base de cálculo Focus inválida")
    collected = datetime.fromisoformat(data["collected_at"])
    if collected.utcoffset() != timedelta(0):
        raise ValueError("Coleta Focus sem horário UTC")
    last = date.fromisoformat(data["rows"][-1]["survey_date"])
    _check_calendar(data["calendar"], START_YEAR, _calendar_end(last))
    for i, row in enumerate(data["rows"]):
        day = date.fromisoformat(row["survey_date"])
        if day > collected.date() or month(day) != month(date(START_YEAR, 1, 1), i):
            raise ValueError("Sequência mensal do Focus inválida")
        project(row, data["calendar"])
    return data


def load_focus(root):
    data = validate(json.loads((root / TARGET).read_text(encoding="utf-8")))
    return {"collected_at": data["collected_at"], "base": data["base"],
            "rows": [project(row, data["calendar"]) for row in data["rows"]]}


def publish(root: Path, inputs):
    target = root / TARGET
    data = validate({**inputs, "collected_at": datetime.now(timezone.utc).isoformat()})
    if target.exists():
        old = validate(json.loads(target.read_text(encoding="utf-8")))
        if (len(data["rows"]) < len(old["rows"]) or any(
            a["survey_date"] < b["survey_date"] for a, b in zip(data["rows"], old["rows"])
        )):
            raise ValueError("Regressão das datas do Focus")
        if {**data, "collected_at": old["collected_at"]} == old:
            return False
    target.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(mode="w", dir=target.parent, encoding="utf-8", delete=False) as f:
        tmp = Path(f.name)
        try:
            json.dump(data, f, ensure_ascii=False, allow_nan=False, indent=2)
            f.write("\n")
        except Exception:
            tmp.unlink(missing_ok=True)
            raise
    try:
        tmp.replace(target)
    finally:
        tmp.unlink(missing_ok=True)
    return True
