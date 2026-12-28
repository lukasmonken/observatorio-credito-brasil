"""Atualização independente do PIB dos estados."""

import sys
from pathlib import Path

import requests
from filelock import FileLock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.informality import open_session
from observatorio.state_gdp import FILE, collect, publish


def main() -> int:
    try:
        with open_session() as session:
            data = collect(session)
        folder = (ROOT / FILE).parent
        folder.mkdir(parents=True, exist_ok=True)
        with FileLock(folder / ".publish.lock", timeout=10):
            changed = publish(ROOT, data)
    except (requests.RequestException, KeyError, ValueError, OSError) as exc:
        print(f"PIB dos estados · Coleta preservada. {type(exc).__name__}: {exc}", file=sys.stderr)
        return 75 if isinstance(exc, requests.RequestException) else 1
    print("PIB dos estados ·", "Atualizado" if changed else "Sem alterações", "· até", data["years"][-1])
    return 0


if __name__ == "__main__":
    sys.exit(main())
