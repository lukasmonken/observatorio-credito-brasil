"""Atualiza o histórico mensal dos juros por instituição e mantém a última versão válida em caso de erro."""

from pathlib import Path
import sys

import requests

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.bank_rates_history import FILE, collect, load_bank_rates_history, publish


def main():
    with requests.Session() as session:
        data = collect(session, old=load_bank_rates_history(ROOT) if (ROOT / FILE).exists() else None)
    status = "Atualizado" if publish(ROOT, data) else "Sem alterações"
    print(f"Histórico de juros por banco · {status} · {len(data['banks'])} instituições · "
          f"{data['dates'][0][:7]} a {data['until']}")


if __name__ == "__main__":
    main()
