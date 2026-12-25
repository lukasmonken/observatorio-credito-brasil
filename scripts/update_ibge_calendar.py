"""Atualização independente da agenda de divulgações do IBGE."""

import sys
from datetime import UTC, datetime
from pathlib import Path

import requests
from filelock import FileLock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.ibge_calendar import FILE, collect, publish
from observatorio.informality import open_session


def main() -> int:
    try:
        with open_session() as session:
            data = collect(session, datetime.now(UTC))
        folder = (ROOT / FILE).parent
        folder.mkdir(parents=True, exist_ok=True)
        with FileLock(folder / ".publish.lock", timeout=10):
            changed = publish(ROOT, data)
    except (requests.RequestException, KeyError, ValueError, OSError) as exc:
        print(f"Agenda do IBGE · Coleta preservada. {type(exc).__name__}: {exc}", file=sys.stderr)
        return 75 if isinstance(exc, requests.RequestException) else 1
    print("Agenda do IBGE ·", "Atualizada" if changed else "Sem alterações", "·", len(data["events"]),
          "datas até", data["events"][-1][0])
    return 0


if __name__ == "__main__":
    sys.exit(main())
