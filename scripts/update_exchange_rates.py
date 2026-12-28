"""Atualização independente do câmbio."""

import sys
from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory

from filelock import FileLock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.client import APIError, SGSClient, TransientAPIError
from observatorio.exchange_rates import FILE, collect, load_exchange_rates, publish


def main() -> int:
    try:
        with TemporaryDirectory() as raw:
            client = SGSClient(raw, "cambio", attempts=3, timeout=30)
            data = collect(client, datetime.now(UTC), load_exchange_rates(ROOT) if (ROOT / FILE).exists() else None)
        folder = (ROOT / FILE).parent
        folder.mkdir(parents=True, exist_ok=True)
        with FileLock(folder / ".publish.lock", timeout=10):
            changed = publish(ROOT, data)
    except (APIError, ValueError, OSError) as exc:
        print(f"Câmbio · Coleta preservada. {exc}", file=sys.stderr)
        return 75 if isinstance(exc, TransientAPIError) else 1
    print("Câmbio ·", "Atualizado" if changed else "Sem alterações", "· até", data["dates"][-1])
    return 0


if __name__ == "__main__":
    sys.exit(main())
