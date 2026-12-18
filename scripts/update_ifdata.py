"""Coleta independente dos relatórios prudenciais do Banco Central."""

import argparse
from datetime import datetime
from pathlib import Path
import sys
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.ifdata import update

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--full", action="store_true", help="Revalidar todo o histórico desde março de 2015")
    args = parser.parse_args()
    changed = update(ROOT, datetime.now(ZoneInfo("America/Sao_Paulo")).date(), args.full)
    print("IFData atualizado." if changed else "IFData sem mudanças.")
