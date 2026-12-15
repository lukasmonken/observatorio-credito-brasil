from datetime import date, timedelta

import pandas as pd
import pytest

from observatorio.config import catalog
from observatorio.freshness import release_window
from observatorio.monitoring import source_freshness
from observatorio.quality import validate_monthly

SPECS = {s["code"]: s for s in catalog()}
AGENDA = {
    "credit": {"2026-12": "2026-12-28"},
    "fiscal": {"2026-12": "2026-12-30"},
    "external": {"2026-12": "2026-12-18"},
    "ibc": {"2027-01": "2027-01-18"},
}


@pytest.mark.parametrize(
    "code,ref,age,deadline",
    [
        (432, "2026-11-01", 14, "2027-01-01"),
        (29034, "2026-09-01", 75, "2026-12-28"),
        (29037, "2026-09-01", 75, "2026-12-28"),
        (20539, "2026-10-01", 44, "2026-12-28"),
        (24439, "2026-10-01", 44, "2026-12-28"),
        (13762, "2026-10-01", 44, "2026-12-30"),
        (22708, "2026-10-01", 44, "2026-12-18"),
        (24364, "2026-10-01", 44, "2027-01-18"),
        (22099, "2026-07-01", 75, "2027-04-08"),
    ],
)
def test_collection_and_dashboard_agree(code, ref, age, deadline):
    spec = SPECS[code]
    values = pd.Series([0.0, None], index=pd.date_range(ref, periods=2, freq="MS"))
    frame = pd.DataFrame(
        {"code": code, "date": values.index, "original": values.values}
    )
    limit = date.fromisoformat(deadline)
    for today in (date(2026, 12, 14), limit, limit + timedelta(days=1)):
        (row,) = source_freshness(frame, [spec], today, AGENDA)
        assert row["Data limite"] == limit.strftime("%d/%m/%Y")
        if today == date(2026, 12, 14):
            assert row["Dias desde o fechamento"] == age
        late = today > limit
        assert (row["Situação"] == "Acima do limite") == late
        checks = validate_monthly(values, spec, today, AGENDA)
        assert (
            any(name == "freshness" and level == "warning" for name, level, _ in checks)
            == late
        )


@pytest.mark.parametrize(
    "calendar",
    [
        None,
        {},
        {"credit": []},
        {"credit": {"2026-12": "invalid"}},
        {"credit": {"2026-12": "2027-12-31"}},
    ],
)
def test_unavailable_calendar_keeps_limits_specific_to_each_series(calendar):
    for code in (29034, 29037):
        rule = release_window("2026-09-01", SPECS[code], calendar)
        assert rule.deadline == date(2026, 12, 26)
        assert "8 semanas" in rule.basis
    credit = release_window("2026-10-01", SPECS[20539], calendar)
    assert credit.deadline == date(2027, 1, 29)
    assert "Catálogo" in credit.basis


def test_group_forecast_does_not_shorten_household_window_or_include_exchange_rate():
    early = {"credit": {"2026-12": "2026-12-21"}}
    assert release_window("2026-09-01", SPECS[29034], early).deadline == date(
        2026, 12, 26
    )
    assert release_window("2026-10-01", SPECS[3698], AGENDA).deadline == date(
        2027, 1, 29
    )


def test_month_end_handles_leap_year_current_month_and_first_overdue_day():
    rule = release_window("2024-02-01", SPECS[433])
    assert rule.end == date(2024, 2, 29)
    assert rule.age(date(2024, 2, 12)) == 0
    assert rule.age(date(2024, 3, 1)) == 1
    assert rule.status(rule.end + timedelta(days=90)) == "Dentro do limite"
    assert rule.status(rule.end + timedelta(days=91)) == "Acima do limite"


def test_published_calendar_used_by_quality_and_pages(tmp_path):
    from observatorio.pipeline import run_pipeline
    from scripts.build_pages_data import build_data
    from tests.test_pipeline import evidence

    calendar = {"credit": {"2021-12": "2021-12-28"}}
    raw = tmp_path / "raw"
    for code in (433, 20539):
        evidence(raw, code, [{"data": "01/10/2021", "valor": "1"}])
    result = run_pipeline(
        start=date(2020, 1, 1),
        end=date(2021, 12, 31),
        codes=[433, 20539],
        full=True,
        replay=raw,
        url="sqlite:///" + str(tmp_path / "db.sqlite"),
        output_root=tmp_path,
        release_calendar=calendar,
    )
    assert result["status"] == "success"
    (tmp_path / "docs").mkdir()
    (tmp_path / "docs/metodologia.md").write_text("Teste")
    payload = build_data(tmp_path, tmp_path / "output")
    assert payload["manifest"]["summary"]["release_calendar"] == calendar
    assert payload["freshness"]["20539"]["deadline"] == "2021-12-28"
    assert any("28/12/2021" in row["message"] for row in payload["quality"])
