"""Atualiza a extensão de habitação mantendo a última versão válida em caso de erro."""

import argparse
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.housing import INDEX, collect, publish


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--raw-dir", type=Path, help="Guardar os arquivos originais para auditoria."
    )
    args = parser.parse_args()
    data = collect(args.raw_dir)
    status = "Atualizado" if publish(ROOT, data) else "Sem alterações"
    print(
        f"Imóveis · {status} · FipeZAP residencial {data['prices']['sale'][INDEX][-1][0]} · "
        f"SINAPI {data['costs']['Brasil'][-1][0]} · Crédito {data['loans'][-1][0]}"
    )


if __name__ == "__main__":
    main()
