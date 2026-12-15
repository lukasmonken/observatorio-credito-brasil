"""Concessões mensais do SGS e calendário financeiro nacional da ANBIMA."""

import pandas as pd
import pytest

from observatorio.config import catalog
from observatorio.credit_calendar import business_days
from observatorio.transform import indicators


SPECS = {s["code"]: s for s in catalog()}


def test_calendar_matches_historical_business_day_count():
    months = pd.date_range("2011-03-01", "2026-10-01", freq="MS")
    assert sum(business_days(m.year, m.month) for m in months) == 3935


@pytest.mark.parametrize(
    "year,month,expected",
    [
        (2000, 4, 19),  # Tiradentes coincidiu com Sexta-feira Santa.
        (2023, 11, 20),  # 20/11 ainda não era feriado nacional.
        (2024, 11, 19),  # 20/11 passou a ser feriado nacional.
        (2024, 2, 19),  # Ano bissexto e Carnaval em fevereiro.
        (2025, 3, 19),  # Carnaval em março.
        (2026, 4, 20),  # Sexta-feira Santa e Tiradentes em dias distintos.
        (2026, 6, 21),  # Corpus Christi.
        (2026, 12, 22),  # 31/12 conta no calendário financeiro.
    ],
)
def test_financial_holidays(year, month, expected):
    assert business_days(year, month) == expected


@pytest.mark.parametrize(
    "segment,raw_code,adjusted_code,october",
    [
        ("Total", 20631, 24439, 703931),
        ("PJ", 20632, 24440, 309969),
        ("PF", 20633, 24441, 393962),
    ],
)
def test_concession_series_and_october_2026_average(
    segment, raw_code, adjusted_code, october
):
    # Valores publicados em R$ milhões. Outubro teve 22 dias de semana e 12/10 na segunda.
    raw, adjusted = SPECS[raw_code], SPECS[adjusted_code]
    for spec in (raw, adjusted):
        assert spec["classification"] == "Concessões"
        assert spec["segment"] == segment
        assert spec["measure_type"] == "flow"
        assert spec["frequency"] == "M" and spec["unit"] == "R$ milhões"
        assert spec["refresh_full_history"] is True
    metrics = {"business_days", "daily_average", "sum12", "sum_ytd"}
    assert raw["seasonally_adjusted"] is False
    assert metrics <= set(raw["allowed_transforms"])
    assert adjusted["seasonally_adjusted"] is True
    assert not metrics.intersection(adjusted["allowed_transforms"])
    assert {"original", "mom_pct", "yoy_pct"} <= set(adjusted["allowed_transforms"])
    values = pd.Series([october], index=pd.to_datetime(["2026-10-01"]))
    row = indicators(values, raw).iloc[0]
    assert row.original == october
    assert row.business_days == 21
    assert row.daily_average == pytest.approx(october / 21, rel=1e-12)


def test_calendar_effect_does_not_change_daily_pace():
    # Fevereiro e março de 2026, com a mesma média diária de R$ 10 milhões.
    values = pd.Series(
        [180.0, 220.0], index=pd.date_range("2026-02-01", periods=2, freq="MS")
    )
    result = indicators(values, SPECS[20631])
    assert result.business_days.tolist() == [18, 22]
    assert result.daily_average.tolist() == [10, 10]
    assert result.mom_pct.iloc[1] == pytest.approx(100 * (220 / 180 - 1))


@pytest.mark.parametrize("missing_row", [True, False])
def test_raw_sums_require_complete_months_and_preserve_zero(missing_row):
    values = pd.Series(
        100.0, index=pd.date_range("2024-01-01", "2025-05-01", freq="MS")
    )
    values.loc["2025-01-01"] = 0
    if missing_row:
        values = values.drop(pd.Timestamp("2024-05-01"))
    else:
        values.loc["2024-05-01"] = float("nan")
    result = indicators(values, SPECS[20633])
    if not missing_row:
        assert result.loc["2024-05-01", "business_days"] == 21
        assert pd.isna(result.loc["2024-05-01", "daily_average"])
    assert pd.isna(result.loc["2024-12-01", "sum_ytd"])
    assert pd.isna(result.loc["2025-04-01", "sum12"])
    assert result.loc["2025-01-01", "daily_average"] == 0
    assert result.loc["2025-01-01", "sum_ytd"] == 0
    assert result.loc["2025-05-01", "sum_ytd"] == 400
    assert result.loc["2025-05-01", "sum12"] == 1100


@pytest.mark.parametrize("metric", ["daily_average", "business_days"])
@pytest.mark.parametrize("spec", [
    SPECS[24439], {**SPECS[20631], "frequency": "Q"},
    {**SPECS[20631], "measure_type": "stock"},
])
def test_reject_calendar_metrics_on_adjusted_or_nonmonthly_data(metric, spec):
    values = pd.Series([100.0], index=pd.to_datetime(["2026-01-01"]))
    with pytest.raises(ValueError, match="fluxo mensal sem ajuste sazonal"):
        indicators(values, {**spec, "allowed_transforms": ["original", metric]})
