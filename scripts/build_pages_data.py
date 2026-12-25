"""Empacota apenas dados públicos validados para a interface estática."""

import argparse
from datetime import datetime, timezone
import hashlib
from itertools import groupby
import json
from pathlib import Path
import sys

import pyarrow as pa
import pyarrow.parquet as pq

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.bulletin import build_bulletin
from observatorio.excel import METRIC_FORMULAS, METRIC_LABELS
from observatorio.freshness import release_window
from observatorio.focus import TARGET as FOCUS_FILE, load_focus
from observatorio.monitoring import read_status
from observatorio.revisions import read_history
from observatorio.snapshot import load_snapshot
from observatorio.treasury import load_treasury
from observatorio.inflation_detail import TABLES, load_detail
from observatorio.extensions import LOADERS
from observatorio.ifdata import TARGET as IFDATA_FILE, load_ifdata


def write_parquet(output, payload, metrics):
    rows = payload["rows"]
    manifest = payload["manifest"]
    catalog = {s["code"]: s for s in payload["catalog"]}
    columns = {
        "code": pa.array([r["code"] for r in rows], type=pa.int64()),
        "date": pa.array([datetime.fromisoformat(r["date"]).date() for r in rows], type=pa.date32()),
        "reference_period": pa.array([r["reference_period"] for r in rows], type=pa.string()),
    }
    for key in ("name", "unit", "source", "source_url", "frequency"):
        columns[key] = pa.array([catalog[r["code"]][key] for r in rows], type=pa.string())
    for key in metrics:
        columns[key] = pa.array([r[key] for r in rows], type=pa.float64())
    table = pa.table(columns).replace_schema_metadata({
        "schema_version": str(payload["schema_version"]), "snapshot_id": manifest["snapshot_id"],
        "as_of": str(manifest["as_of"]), "price_base_month": str(manifest["price_base_month"]),
    })
    buffer = pa.BufferOutputStream()
    pq.write_table(table, buffer, compression="snappy")
    content = buffer.getvalue().to_pybytes()
    digest = hashlib.sha256(content).hexdigest()
    filename = f"series-{digest[:16]}.parquet"
    (output / filename).write_bytes(content)
    return {"file": filename, "sha256": digest}


def write_dataset(output, prefix, value):
    encoded = json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
    digest = hashlib.sha256(encoded).hexdigest()
    name = f"{prefix}-{digest[:16]}.json"
    (output / name).write_bytes(encoded)
    return {"file": name, "sha256": digest}


def split_last_comparison(events, meta):
    """O histórico completo só é baixado em Revisões. A base inicial leva a última comparação."""
    comparisons = meta["comparisons"] if meta else []
    last = comparisons[-1]["snapshot_id"] if comparisons else None
    return [event for event in events if event["snapshot_id"] == last]


def pack_ifdata(dataset):
    """Publica uma lista por coluna, com cada entidade em sequência. Nenhum valor é arredondado."""
    columns = dataset["columns"]
    keys = [columns.index(name) for name in ("code", "kind", "date")]
    rows = sorted(dataset["rows"], key=lambda row: [row[i] for i in keys])
    values = [[row[i] for row in rows] for i in range(len(columns))]
    for name in ("code", "name", "kind", "caveat"):
        i = columns.index(name)
        values[i] = [[value, len(list(group))] for value, group in groupby(values[i])]
    header = {key: dataset[key] for key in ("source_url", "collected_at", "rows_sha256")}
    return {"schema_version": 2, **header, "columns": columns, "count": len(rows), "values": values}


def partition_inflation(output, dataset):
    # Índice geral e grupos permitem comparar todas as localidades na primeira consulta.
    shared, local = [], {}
    for row in dataset["rows"]:
        if row[1] == "1" or dataset["categories"][row[2]]["level"] <= 1:
            shared.append(row)
        else:
            local.setdefault(row[1], []).append(row)
    regional = {
        loc: write_dataset(output, "inflation", {"location": loc, "table": dataset["table"], "rows": rows})
        for loc, rows in sorted(local.items())
    }
    header = write_dataset(output, "inflation", dict(dataset, rows=shared, regional=regional))
    return dict(header, name=dataset["name"], regional=regional)


def build_data(root, output):
    frame, catalog, quality, manifest = load_snapshot(root)
    pointer = json.loads((root / "data/processed/latest.json").read_text())
    history, meta = read_history(root / pointer["path"], manifest)
    bulletin = build_bulletin(frame, catalog, manifest, history, meta)
    latest = frame.dropna(subset=["original"]).groupby("code").date.max()
    freshness = {}
    for spec in catalog:
        code = spec["code"]
        if code in latest:
            ref = latest[code]
            window = release_window(ref, spec, manifest["summary"].get("release_calendar"))
            freshness[str(code)] = {
                "reference": ref.date().isoformat(), "end": window.end.isoformat(),
                "deadline": window.deadline.isoformat(), "basis": window.basis,
            }
    numeric_columns = sorted(set().union(*(s["allowed_transforms"] for s in catalog)))
    frame = frame[["code", "date", *[m for m in numeric_columns if m in frame]]].copy()
    quarterly_codes = {s["code"] for s in catalog if s["frequency"] == "Q"}
    frame["reference_period"] = [f"{r.date.quarter}º tri/{r.date.year}" if r.code in quarterly_codes else r.date.strftime("%m/%Y") for r in frame.itertuples()]
    frame["date"] = frame.date.dt.strftime("%Y-%m-%d")
    monitoring_error = None
    try:
        monitoring = read_status(root)
        if monitoring is not None:
            monitoring = {key: monitoring[key] for key in ("status", "started_at", "ended_at", "last_success_at", "duration_seconds", "failed_series", "stage") if key in monitoring}
    except (ValueError, OSError):
        monitoring = None
        monitoring_error = "Estado operacional indisponível; os dados publicados foram validados."
    events = history.to_dict("records")
    payload = {
        "schema_version": 1,
        "bulletin": bulletin,
        "manifest": {key: manifest[key] for key in ("snapshot_id", "created_at", "as_of", "rows", "series", "summary", "price_base_month")},
        "catalog": catalog,
        "freshness": freshness,
        "rows": json.loads(frame.to_json(orient="records", double_precision=15)),
        "quality": json.loads(quality.to_json(orient="records")),
        "history": split_last_comparison(events, meta), "history_meta": meta,
        "monitoring": monitoring, "monitoring_error": monitoring_error,
        "labels": METRIC_LABELS, "formulas": METRIC_FORMULAS,
        "methodology": (root / "docs/metodologia.md").read_text(),
    }
    if (root / FOCUS_FILE).exists():
        payload["focus"] = load_focus(root)
    if (root / "data/treasury/central.json").exists():
        payload["treasury"] = load_treasury(root)
    regional_file = root / "data/regional/desocupacao.json"
    payload["regional_labor"] = json.loads(regional_file.read_text()) if regional_file.exists() else []
    inflation_files = {}
    output.mkdir(parents=True, exist_ok=True)
    payload["history_file"] = write_dataset(output, "history", {
        "schema_version": 1, "snapshot_id": manifest["snapshot_id"], "events": events,
    })
    if (root / IFDATA_FILE).exists():
        institutions = load_ifdata(root)
        payload["ifdata_file"] = dict(write_dataset(output, "ifdata", pack_ifdata(institutions)), collected_at=institutions["collected_at"])
    payload["extensions"] = {}
    if (root / "data/extensions").exists():
        for key, loader in LOADERS.items():
            if key == "ibge_calendar":  # Pequena e usada na abertura do site: vai na base principal.
                payload[key] = loader(root)
                continue
            payload["extensions"][key] = write_dataset(output, "extension", loader(root))
    for table in TABLES:
        if not (root / "data/inflation" / f"{table}.json").exists():
            continue
        inflation_files[table] = partition_inflation(output, load_detail(root, table))
    payload["inflation_files"] = inflation_files
    payload["parquet"] = write_parquet(output, payload, [m for m in numeric_columns if m in frame])
    content = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
    output.mkdir(parents=True, exist_ok=True)
    filename = f"data-{hashlib.sha256(content).hexdigest()[:16]}.json"
    (output / filename).write_bytes(content)
    (output / "site.json").write_text(json.dumps({
        "schema_version": 1, "built_at": datetime.now(timezone.utc).isoformat(), "data": filename,
        "parquet": payload["parquet"], "extensions": payload["extensions"], "inflation": list(inflation_files.values()),
        "ifdata": payload.get("ifdata_file"), "history": payload["history_file"], "sha256": hashlib.sha256(content).hexdigest(),
        "snapshot_id": manifest["snapshot_id"],
    }))
    return payload


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "web/generated")
    args = parser.parse_args()
    result = build_data(ROOT, args.output)
    print(f"Dados validados: {result['manifest']['rows']} observações, {result['manifest']['series']} séries.")
