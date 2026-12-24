"""Atualização independente da informalidade e da subutilização da PNAD Contínua."""

import sys
from pathlib import Path

import requests
from filelock import FileLock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.informality import FILE, collect, open_session, publish


def main() -> int:
    try:
        with open_session() as session:
            data = collect(session)
        folder = (ROOT / FILE).parent
        folder.mkdir(parents=True, exist_ok=True)
        with FileLock(folder / ".publish.lock", timeout=10):
            changed = publish(ROOT, data)
    except (requests.RequestException, KeyError, ValueError, OSError) as exc:
        print(f"Informalidade · Coleta preservada. {type(exc).__name__}: {exc}", file=sys.stderr)
        return 75 if isinstance(exc, requests.RequestException) else 1
    print("Informalidade ·", "Atualizado" if changed else "Sem alterações", "· Brasil até",
          data["dates"][-1][:7], "· Estados até", data["quarters"][-1])
    return 0


if __name__ == "__main__":
    sys.exit(main())
