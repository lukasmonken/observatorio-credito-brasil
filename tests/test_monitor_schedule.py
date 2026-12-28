"""O monitor confere o site depois da publicação, nunca no instante da integração."""

from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1] / ".github/workflows"


def test_monitor_waits_for_the_publication():
    monitor = (ROOT / "monitor-pages.yml").read_text(encoding="utf-8")
    triggers = monitor.split("\npermissions:", 1)[0]
    assert re.findall(r"^  (\w+):", triggers, re.M) == ["schedule", "workflow_dispatch", "workflow_run"]
    published = re.search(r"workflows: \['([^']+)'\]", triggers).group(1)
    pages = (ROOT / "pages.yml").read_text(encoding="utf-8")
    assert pages.startswith(f"name: {published}\n")


def test_monitor_ignores_only_cancelled_publications():
    # A fila cancela uma publicação quando outra a substitui. O site antigo ainda no ar não é um erro.
    monitor = (ROOT / "monitor-pages.yml").read_text(encoding="utf-8")
    condition = re.search(r"  monitor:\n(?: +#.*\n)*    if: (.+)\n", monitor).group(1)
    expression = (condition.replace("github.event.workflow_run.", "").replace("github.event_name", "name")
                  .replace("||", "or").replace("&&", "and"))

    def runs(name, event="push", conclusion="success"):
        return eval(expression, {}, {"name": name, "event": event, "conclusion": conclusion})  # noqa: S307

    assert runs("schedule", "", "") and runs("workflow_dispatch", "", "")
    assert runs("workflow_run") and runs("workflow_run", conclusion="failure") and runs("workflow_run", conclusion="timed_out")
    assert not runs("workflow_run", conclusion="cancelled") and not runs("workflow_run", "pull_request")
