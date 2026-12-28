"""A varredura integral do crédito livre e por estado depende do cron de origem, não do dia em que o runner começou."""

from pathlib import Path
import re
import subprocess

import pytest

FOLDER = Path(__file__).resolve().parents[1] / ".github/workflows"
WORKFLOW = (FOLDER / "update-extensions.yml").read_text(encoding="utf-8")
QUOTES = (FOLDER / "update-quotes.yml").read_text(encoding="utf-8")
FULL, QUICK, DAILY = "51 16 * * 1", "51 16 * * 3,5", "51 16 * * 2,4"


def test_quick_condition_matches_a_declared_cron():
    assert re.findall(r"- cron: '([^']+)'", WORKFLOW) == [FULL, QUICK]
    assert re.findall(r"- cron: '([^']+)'", QUOTES) == [DAILY]
    assert re.findall(r'"\$SCHEDULE" == \'([^\']+)\'', WORKFLOW) == [QUICK]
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


@pytest.mark.parametrize("schedule,count", [(QUICK, 20), (FULL, 20), ("", 20)])
def test_every_run_collects_all_sources(schedule, count):
    # Uma execução parcial contaria como sucesso das vinte fontes e esconderia uma falha do vigia.
    lines = re.search(r"( +keys=\(.+?)\n +for key in", WORKFLOW, re.S).group(1)
    result = subprocess.run(["bash", "-c", lines + '\necho "${keys[@]}"'], env={"SCHEDULE": schedule}, capture_output=True, text=True)  # noqa: S603, S607
    keys = result.stdout.split()
    assert len(keys) == count and keys[-1] == "exchange_rates"


def test_quotes_run_apart_with_the_same_rules():
    assert re.search(r"for key in (.+); do", QUOTES).group(1).split() == ["treasury_direct", "exchange_rates"]
    # Só o cabeçalho e a lista de fontes mudam. A fila de publicação é a mesma.
    for part in (r"concurrency:.*?group: (\S+ \S+ \S+)", r"(permissions:\n  contents: read)\n", r"( +- name: Autorizar publicação.+)\Z",
                 r"(uses: actions/setup-python.+?requirements-update\.txt)"):
        assert re.search(part, QUOTES, re.S).group(1) == re.search(part, WORKFLOW, re.S).group(1)


@pytest.mark.parametrize("workflow,sources", [(WORKFLOW, 20), (QUOTES, 2)], ids=["extensions", "quotes"])
def test_job_outlives_every_slow_source_and_the_publication(workflow, sources):
    # Se o job for interrompido, as fontes já coletadas também se perdem.
    limit, each = (int(re.search(p, workflow).group(1)) for p in (r"timeout-minutes: (\d+)", r"timeout --kill-after=15s (\d+)m"))
    script = (FOLDER.parents[1] / "scripts/publish_collection_pr.sh").read_text(encoding="utf-8")
    publication = int(re.search(r"attempt<(\d+)", script).group(1)) * 20 / 60
    assert limit >= sources * (each + 0.25) + publication + 5
