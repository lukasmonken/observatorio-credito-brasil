"""A varredura integral do crédito livre e por estado depende do cron de origem, não do dia em que o runner começou."""

from pathlib import Path
import re
import subprocess

import pytest

WORKFLOW = (Path(__file__).resolve().parents[1] / ".github/workflows/update-extensions.yml").read_text(encoding="utf-8")
FULL, QUICK, DAILY = "51 16 * * 1", "51 16 * * 3,5", "51 16 * * 2,4"


def test_quick_condition_matches_a_declared_cron():
    assert re.findall(r"- cron: '([^']+)'", WORKFLOW) == [FULL, QUICK, DAILY]
    assert re.findall(r'"\$SCHEDULE" == \'([^\']+)\'', WORKFLOW) == [DAILY, QUICK]
    assert "SCHEDULE: ${{ github.event.schedule }}" in WORKFLOW
    assert "date -u" not in WORKFLOW


@pytest.mark.parametrize("schedule,key,quick", [
    (QUICK, "credit_detail", True), (FULL, "credit_detail", False), ("", "credit_detail", False),
    (QUICK, "credit_states", True), (FULL, "credit_states", False), ("", "credit_states", False),
    (QUICK, "comex", False), (QUICK, "bank_rates", False), (QUICK, "bank_rates_history", False), (QUICK, "jobs", False), (QUICK, "informality", False), (QUICK, "savings", False),
    (QUICK, "ibge_calendar", False), (QUICK, "sector_credit", False),
    (QUICK, "world", False), (QUICK, "minimum_wage", False), (QUICK, "state_income", False), (QUICK, "state_gdp", False), (QUICK, "treasury_direct", False), (QUICK, "pix", False), (QUICK, "bank_fees", False), (QUICK, "state_retail", False), (QUICK, "exchange_rates", False),
])
def test_condition_in_bash(schedule, key, quick):
    condition = re.search(r"if (\[\[ \"\$SCHEDULE\"[^\n]+?credit_\* \]\]); then", WORKFLOW).group(1)
    result = subprocess.run(["bash", "-c", condition], env={"SCHEDULE": schedule, "key": key})  # noqa: S603, S607
    assert (result.returncode == 0) is quick


@pytest.mark.parametrize("schedule,count", [(DAILY, 2), (QUICK, 20), (FULL, 20), ("", 20)])
def test_daily_run_collects_only_daily_sources(schedule, count):
    lines = re.search(r"( +keys=\(.+?)\n +for key in", WORKFLOW, re.S).group(1)
    result = subprocess.run(["bash", "-c", lines + '\necho "${keys[@]}"'], env={"SCHEDULE": schedule}, capture_output=True, text=True)  # noqa: S603, S607
    keys = result.stdout.split()
    assert len(keys) == count and keys[-1] == "exchange_rates"
