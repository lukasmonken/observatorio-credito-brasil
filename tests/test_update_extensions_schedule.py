"""A varredura integral do crédito livre e por estado depende do cron de origem, não do dia em que o runner começou."""

from pathlib import Path
import re
import subprocess

import pytest

WORKFLOW = (Path(__file__).resolve().parents[1] / ".github/workflows/update-extensions.yml").read_text(encoding="utf-8")
FULL, QUICK = "51 16 * * 1", "51 16 * * 3,5"


def test_quick_condition_matches_a_declared_cron():
    assert re.findall(r"- cron: '([^']+)'", WORKFLOW) == [FULL, QUICK]
    assert re.findall(r'"\$SCHEDULE" == \'([^\']+)\'', WORKFLOW) == [QUICK]
    assert "SCHEDULE: ${{ github.event.schedule }}" in WORKFLOW
    assert "date -u" not in WORKFLOW


@pytest.mark.parametrize("schedule,key,quick", [
    (QUICK, "credit_detail", True), (FULL, "credit_detail", False), ("", "credit_detail", False),
    (QUICK, "credit_states", True), (FULL, "credit_states", False), ("", "credit_states", False),
    (QUICK, "comex", False), (QUICK, "bank_rates", False), (QUICK, "jobs", False), (QUICK, "informality", False), (QUICK, "savings", False),
    (QUICK, "ibge_calendar", False), (QUICK, "sector_credit", False),
    (QUICK, "world", False), (QUICK, "minimum_wage", False), (QUICK, "state_income", False),
])
def test_condition_in_bash(schedule, key, quick):
    condition = re.search(r"if (\[\[ \"\$SCHEDULE\".+?\]\]); then", WORKFLOW).group(1)
    result = subprocess.run(["bash", "-c", condition], env={"SCHEDULE": schedule, "key": key})  # noqa: S603, S607
    assert (result.returncode == 0) is quick
