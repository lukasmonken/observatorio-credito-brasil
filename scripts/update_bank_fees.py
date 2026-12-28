"""Atualização independente das tarifas dos bancos."""

import sys
from pathlib import Path

import requests
from filelock import FileLock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.bank_fees import FILE, collect, load_bank_fees, publish
from observatorio.focus_client import ServiceUnavailable
from observatorio.informality import open_session


def main() -> int:
    try:
        with open_session() as session:
            data = collect(session, load_bank_fees(ROOT) if (ROOT / FILE).exists() else None)
        folder = (ROOT / FILE).parent
        folder.mkdir(parents=True, exist_ok=True)
        with FileLock(folder / ".publish.lock", timeout=10):
            changed = publish(ROOT, data)
    except (requests.RequestException, ServiceUnavailable, KeyError, ValueError, OSError) as exc:
        print(f"Tarifas dos bancos · Coleta preservada. {type(exc).__name__}: {exc}", file=sys.stderr)
        return 75 if isinstance(exc, (requests.RequestException, ServiceUnavailable)) else 1
    print("Tarifas dos bancos ·", "Atualizado" if changed else "Sem alterações", "·", len(data["banks"]), "instituições")
    return 0


if __name__ == "__main__":
    sys.exit(main())
