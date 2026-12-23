"""Gera referências Python para testar os cálculos executados no navegador."""
from bisect import bisect_left
from calendar import monthrange
from collections import Counter
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP, localcontext
import json
from math import prod
from pathlib import Path
import sys

import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from observatorio.credit_calendar import is_business_day
from observatorio.revisions import compare_collections
from observatorio.transform import lag_pairs, compare_base100


def focus_reference(observation, calendar):
    """Recalcula a projeção a partir das medianas, sem usar focus.project."""
    survey = date.fromisoformat(observation["survey_date"])
    start = (survey.replace(day=28) + timedelta(days=4)).replace(day=1)
    end = start.replace(year=start.year + 1) - timedelta(days=1)
    prices = [observation["ipca"][d.date().isoformat()] for d in pd.date_range(start, end, freq="MS")]
    # Em julho (novembro até 2011), a agenda seguinte substitui a estimativa.
    cutoff = 11 if survey.year < 2012 else 7
    path = []
    for name, forecast in observation["selic"].items():
        meeting, year = name.split("/")
        estimated = int(year) > survey.year and survey.month < cutoff
        schedule = calendar[str(int(year) - int(estimated))]
        decision = date.fromisoformat(schedule[int(meeting[1:]) - 1])
        if estimated:
            decision += timedelta(weeks=52)
        path.append((decision, name, forecast, estimated))
    path.sort()
    # No próprio dia da decisão ainda vale a taxa anterior.
    decisions = [item[0] for item in path]
    rates = [observation["initial_target"], *(item[2] for item in path)]
    counts = Counter(
        rates[bisect_left(decisions, day)]
        for day in pd.date_range(start, end).date if is_business_day(day)
    )
    with localcontext() as ctx:
        ctx.prec = 40
        nominal = prod(
            (1 + Decimal(rate) / 100) ** (Decimal(days) / 252)
            for rate, days in counts.items()
        )
        inflation = prod(1 + Decimal(price) / 100 for price in prices)
        factors = {"nominal": nominal, "ipca": inflation, "real_rate": nominal / inflation}
        values = {key: (factor - 1) * 100 for key, factor in factors.items()}
        display = {
            key: str(value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)).replace(".", ",")
            for key, value in values.items()
        }
    return {
        "survey_date": survey.isoformat(), "window_start": start.isoformat(), "window_end": end.isoformat(),
        "business_days": sum(counts.values()), "initial_target": float(rates[0]),
        "prices": [float(v) for v in prices], "estimated_calendar": any(item[3] for item in path),
        "meetings": [[name, stamp.isoformat(), float(rate), est] for stamp, name, rate, est in path],
        "values": {key: float(value) for key, value in values.items()}, "display": display,
    }


raw_focus = json.loads((ROOT / "data/focus/expectations.json").read_text(), parse_float=Decimal)
focus = [focus_reference(item, raw_focus["calendar"]) for item in raw_focus["rows"]]
config = json.loads((ROOT / "web/generated/site.json").read_text())
data = json.loads((ROOT / "web/generated" / config["data"]).read_text())
frame = pd.DataFrame(data["rows"])
frame["date"] = pd.to_datetime(frame.date)
cases = []
for xc, yc, metric in [(432, 21084, "diff_pp"), (20539, 20631, "yoy_pct")]:
    x = frame.loc[frame.code == xc].set_index("date")[metric].dropna()
    y = frame.loc[frame.code == yc].set_index("date")[metric].dropna()
    for lag in [0, 6, 12, 24]:
        pairs = lag_pairs(x, y, lag).loc["2015-01-01":"2025-06-01"]
        records = pairs.rename_axis("date").reset_index()
        records["date"] = records.date.dt.strftime("%Y-%m-%d")
        r = pairs.x.corr(pairs.y) if len(pairs) >= 12 and pairs.x.std() > 0 and pairs.y.std() > 0 else None
        cases.append(dict(xc=xc, yc=yc, metric=metric, lag=lag, start="2015-01-01", end="2025-06-01", pairs=records.to_dict("records"), r=r))
comparisons = []
meta = data["history_meta"]
history = json.loads((ROOT / "web/generated" / config["history"]["file"]).read_text())["events"]
if meta:
    ids = [meta["baseline_snapshot_id"], *[c["snapshot_id"] for c in meta["comparisons"]]]
    for earlier, later in [(ids[0], ids[-1]), (ids[-2], ids[-1])]:
        result = compare_collections(pd.DataFrame(history), meta, earlier, later)
        comparisons.append(dict(earlier=earlier, later=later, expected=result.to_dict("records")))
# A meta da última pesquisa Focus vale no cartão quando é posterior ao mês da série mensal.
monthly = frame.loc[(frame.code == 432) & frame.original.notna()].sort_values("date").iloc[-1]
survey = raw_focus["rows"][-1]
closing = monthly.date.date().replace(day=monthrange(monthly.date.year, monthly.date.month)[1])
current = date.fromisoformat(survey["survey_date"]) > closing
overview_selic = {
    "value": float(survey["initial_target"]) if current else float(monthly.original),
    "reference": survey["survey_date"] if current else monthly.date.strftime("%Y-%m-%d"),
    "current": current,
}
(ROOT / "web/generated/parity.json").write_text(json.dumps(dict(correlations=cases, comparisons=comparisons, focus=focus, overview_selic=overview_selic), allow_nan=False))

comparison, base = compare_base100(frame.loc[frame.date.between('2018-01-01', '2025-06-01')], [20539, 20631, 20714])
comparison['date'] = comparison.date.dt.strftime('%Y-%m-%d')
fixture = {'base': base.strftime('%Y-%m-%d'), 'rows': json.loads(comparison[['code', 'date', 'base100']].to_json(orient='records', double_precision=15))}
(ROOT / 'web/generated/base100-parity.json').write_text(json.dumps(fixture))
