"""Atualização independente dos empregos com carteira assinada, com séries do Novo Caged."""

import sys
from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory

from filelock import FileLock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.client import APIError, SGSClient, TransientAPIError
from observatorio.jobs import CODES, FILE, collect, publish


def main() -> int:
    try:
        with TemporaryDirectory() as raw:
            client = SGSClient(raw, "empregos", attempts=3, timeout=20, monthly_codes=CODES)
            data = collect(client, datetime.now(UTC))
        folder = (ROOT / FILE).parent
        folder.mkdir(parents=True, exist_ok=True)
        with FileLock(folder / ".publish.lock", timeout=10):
            changed = publish(ROOT, data)
    except (APIError, ValueError, OSError) as exc:
        print(f"Empregos formais · Coleta preservada. {exc}", file=sys.stderr)
        return 75 if isinstance(exc, TransientAPIError) else 1
    print("Empregos formais ·", "Atualizado" if changed else "Sem alterações", "·",
          len(CODES), "séries até", data["dates"][-1][:7])
    return 0


if __name__ == "__main__":
    sys.exit(main())
