"""Bases necessárias para recuperar o Pages, além da coleta do SGS."""

import json
from pathlib import Path
from shutil import copyfile

import pytest

from scripts.backup_validation import EXTRA_FILES, REGIONAL_FILE, validate_supplements

ROOT = Path(__file__).resolve().parents[1]
MONITOR = "data/processed/monitoring.json"
SUCCESS = {
    "status": "success",
    "snapshot_id": "coleta",
    "started_at": "2026-12-18T11:20:00+00:00",
    "ended_at": "2026-12-18T11:24:00+00:00",
    "last_success_at": "2026-12-18T11:24:00+00:00",
}


@pytest.fixture
def staged(tmp_path):
    for name in EXTRA_FILES:
        path = tmp_path / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.touch()
    # O job diário roda o pytest com a nova tentativa ainda em andamento.
    (tmp_path / MONITOR).write_text(json.dumps(SUCCESS))
    copyfile(ROOT / REGIONAL_FILE, tmp_path / REGIONAL_FILE)
    return tmp_path


def test_complete_supplements_and_later_failure(staged):
    for name in EXTRA_FILES:
        if name not in (MONITOR, REGIONAL_FILE):
            copyfile(ROOT / name, staged / name)
    validate_supplements(staged, "coleta")
    failed = {**SUCCESS, "status": "failed", "failed_series": [432],
              "last_success_at": "2026-12-17T11:24:00+00:00"}
    del failed["snapshot_id"]
    (staged / MONITOR).write_text(json.dumps(failed))
    validate_supplements(staged, "coleta")
    assert json.loads((staged / MONITOR).read_bytes()) == failed


@pytest.mark.parametrize("name", EXTRA_FILES)
def test_missing_supplement_blocks_backup(staged, name):
    (staged / name).unlink()
    with pytest.raises(ValueError, match="Arquivo complementar ausente"):
        validate_supplements(staged, "coleta")


def test_link_to_another_territorial_file_is_rejected(staged):
    path = staged / REGIONAL_FILE
    path.unlink()
    path.symlink_to(ROOT / REGIONAL_FILE)
    with pytest.raises(ValueError, match="inseguro"):
        validate_supplements(staged, "coleta")


@pytest.mark.parametrize("change", [
    {"snapshot_id": "outra"},
    {"snapshot_id": None},
    {"failed_series": [432]},
    {"last_success_at": "2026-12-17T12:00:00+00:00"},
    {"status": "running", "ended_at": None},
    {"status": "cancelled", "snapshot_id": "outra"},
])
def test_inconsistent_monitoring_blocks_backup(staged, change):
    (staged / MONITOR).write_text(json.dumps({**SUCCESS, **change}))
    with pytest.raises(ValueError, match="onitoramento"):
        validate_supplements(staged, "coleta")


@pytest.mark.parametrize("defect", ["missing", "duplicate", "gap", "different", "range", "bool"])
def test_regional_data_requires_common_window_and_valid_rates(staged, defect):
    path = staged / REGIONAL_FILE
    rows = json.loads(path.read_bytes())
    rates = rows[-1]["rates"]
    if defect == "missing":
        rows.pop()
    elif defect == "duplicate":
        rows[-1] = rows[-2]
    elif defect == "gap":
        rates.pop(min(rates))
    elif defect == "different":
        rows[-1]["rates"] = {f"{int(q) - 100}": v for q, v in rates.items()}
    else:
        rates[min(rates)] = True if defect == "bool" else 101
    path.write_text(json.dumps(rows))
    with pytest.raises(ValueError, match="PNAD"):
        validate_supplements(staged, "coleta")


def test_valid_inflation_series_in_wrong_file_is_rejected(staged):
    copyfile(ROOT / "data/inflation/7062.json", staged / "data/inflation/7060.json")
    with pytest.raises(ValueError, match="Tabela de inflação incompatível"):
        validate_supplements(staged, "coleta")
