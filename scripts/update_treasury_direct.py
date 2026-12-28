"""Atualização independente das taxas do Tesouro Direto."""

import sys
from pathlib import Path

import requests
from filelock import FileLock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.informality import open_session
from observatorio.treasury_direct import FILE, collect, publish


def main() -> int:
    try:
        with open_session() as session:
            data = collect(session)
        folder = (ROOT / FILE).parent
        folder.mkdir(parents=True, exist_ok=True)
        with FileLock(folder / ".publish.lock", timeout=10):
            changed = publish(ROOT, data)
    except (requests.RequestException, KeyError, ValueError, OSError) as exc:
        print(f"Tesouro Direto · Coleta preservada. {type(exc).__name__}: {exc}", file=sys.stderr)
        return 75 if isinstance(exc, requests.RequestException) else 1
    print("Tesouro Direto ·", "Atualizado" if changed else "Sem alterações", "· até", data["date"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
