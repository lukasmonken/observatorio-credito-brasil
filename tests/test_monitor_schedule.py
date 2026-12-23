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
