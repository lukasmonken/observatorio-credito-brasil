"""Atualiza os juros por instituição e mantém a última versão válida em caso de erro."""

from pathlib import Path
import sys

import requests

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.bank_rates import collect, publish


def main():
    with requests.Session() as session:
        data = collect(session)
    status = "Atualizado" if publish(ROOT, data) else "Sem alterações"
    print(f"Juros por banco · {status} · {len(data['banks'])} instituições · "
          f"{' a '.join(data['week'])} · imóveis {data['month'][:7]}")


if __name__ == "__main__":
    main()
