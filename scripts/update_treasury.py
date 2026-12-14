"""Atualiza os fluxos mensais da STN sem alterar o snapshot do Banco Central."""

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.treasury import collect, publish


def main():
    data = collect()
    changed = publish(ROOT, data)
    rows = data["rows"]
    status = "Atualizado" if changed else "Sem alterações"
    print(
        f"RTN · {status} · {len(rows)} meses · {rows[0]['date']} a {rows[-1]['date']}"
    )


if __name__ == "__main__":
    main()
