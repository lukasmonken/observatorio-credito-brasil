"""Collect IBGE inflation details without changing the validated SGS snapshot."""
from pathlib import Path
import sys
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.inflation_detail import TABLES, collect, load_detail, publish

if __name__ == "__main__":
    datasets = {}
    for table in TABLES:
        print(f"Coletando {TABLES[table]['name']}", flush=True)
        path = ROOT / "data/inflation" / f"{table}.json"
        previous = load_detail(ROOT, table) if path.exists() else None
        datasets[table] = collect(table, previous=previous)
        print(f"Validado: {len(datasets[table]['rows'])} observações", flush=True)
    print(publish(ROOT, datasets))
