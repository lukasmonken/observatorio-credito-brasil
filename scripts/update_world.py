"""Atualização independente dos indicadores internacionais do Banco Mundial."""

import sys
from datetime import UTC, datetime
from pathlib import Path

import requests
from filelock import FileLock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.informality import open_session
from observatorio.world import FILE, collect, count, publish


def main() -> int:
    try:
        with open_session() as session:
            data = collect(session, datetime.now(UTC))
        folder = (ROOT / FILE).parent
        folder.mkdir(parents=True, exist_ok=True)
        with FileLock(folder / ".publish.lock", timeout=10):
            changed = publish(ROOT, data)
    except (requests.RequestException, KeyError, ValueError, OSError) as exc:
        print(f"Dados internacionais · Coleta preservada. {type(exc).__name__}: {exc}", file=sys.stderr)
        return 75 if isinstance(exc, requests.RequestException) else 1
    print("Dados internacionais ·", "Atualizado" if changed else "Sem alterações", "·", count(data),
          "valores até", data["years"][-1])
    return 0


if __name__ == "__main__":
    sys.exit(main())
