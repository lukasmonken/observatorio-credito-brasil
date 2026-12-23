"""Atualização independente das séries de modalidades, juros e prazos do BCB."""

import argparse
import sys
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory

from filelock import FileLock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.client import APIError, SGSClient, TransientAPIError
from observatorio.credit_detail import BRASILIA, CODES, FILE, SCHEMA, TOTALS, collect, load_credit_detail, publish


def unchanged(client, previous, now):
    """Entre varreduras integrais, verificar a última referência dos dois segmentos."""
    if previous["schema_version"] != SCHEMA:
        return False
    start = date.fromisoformat(previous["dates"][-1])
    end = now.astimezone(BRASILIA).date().replace(day=1) - timedelta(days=1)
    for code in TOTALS.values():
        rows = client.fetch(code, start, end)
        if (len(rows) != 1 or rows[0]["data"] != start.strftime("%d/%m/%Y")
                or float(rows[0]["valor"]) != previous["series"][str(code)][-1]):
            return False
    return True


def main(*, quick=False) -> int:
    try:
        with TemporaryDirectory() as raw:
            client = SGSClient(
                raw, "credito", attempts=3, timeout=20, monthly_codes=CODES
            )
            now = datetime.now(UTC)
            if quick and (ROOT / FILE).exists() and unchanged(client, load_credit_detail(ROOT), now):
                print("Crédito livre · A última referência dos totais PF e PJ não mudou.")
                return 0
            data = collect(client, now)
        folder = (ROOT / FILE).parent
        folder.mkdir(parents=True, exist_ok=True)
        with FileLock(folder / ".publish.lock", timeout=10):
            changed = publish(ROOT, data)
    except (APIError, ValueError, OSError) as exc:
        print(f"Crédito livre · Coleta preservada. {exc}", file=sys.stderr)
        return 75 if isinstance(exc, TransientAPIError) else 1
    print(
        "Crédito livre ·",
        "Atualizado" if changed else "Sem alterações",
        "·",
        len(CODES),
        "séries até",
        data["dates"][-1][:7],
    )
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--quick", action="store_true", help="Consultar totais antes de baixar as 62 séries")
    sys.exit(main(quick=parser.parse_args().quick))
