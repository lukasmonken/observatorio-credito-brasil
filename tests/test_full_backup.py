"""Exercita a mesma revisão imutável usada pelo job do Google Drive."""

import hashlib
import json
from pathlib import Path
from zipfile import ZipFile

import pytest

from scripts.backup_data import create_backup
from scripts.backup_format import INDEX, OTHER_SOURCE, POINTER, RETIRED, verify_index
from scripts.backup_validation import EXTRA_FILES
from scripts.restore_backup import restore_backup

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module")
def backup(tmp_path_factory):
    if not (ROOT / ".git").exists():
        pytest.skip("O teste de exportação requer uma revisão Git")
    path = tmp_path_factory.mktemp("drive") / "site.zip"
    digest = create_backup(ROOT, path, full=True)
    with ZipFile(path) as archive:
        return path, digest, json.loads(archive.read(INDEX)), json.loads(archive.read(POINTER))


def test_restore_complete_site(backup, tmp_path):
    archive, digest, index, pointer = backup
    destination = tmp_path / "site"
    result = restore_backup(archive, destination, digest, expected_commit=index["commit"])
    assert result["version"] == 2 and result["snapshot_id"] == pointer["snapshot_id"]
    assert result["commit"] == index["commit"]
    assert set(EXTRA_FILES) <= set(index["sha256"])
    assert (destination / "web/src/app.js").is_file()
    assert (destination / pointer["path"] / "revision_history.csv").is_file()
    assert all(not OTHER_SOURCE.fullmatch(n) for n in (
        ".env", "data/raw/secret.json", "scripts/.env", "web/dist/site.json",
        "private-key.pem", ".git/config", "web/node_modules/package/index.js",
    ))
    for name, sha in index["sha256"].items():
        assert hashlib.sha256((destination / name).read_bytes()).hexdigest() == sha


def test_reject_wrong_commit_and_incomplete_inventory(backup, tmp_path):
    path, digest, index, pointer = backup
    dest = tmp_path / "missing"
    with pytest.raises(ValueError, match="Commit divergente"):
        restore_backup(path, dest, digest, expected_commit="0" * 40)
    assert not dest.exists()
    for name in (*EXTRA_FILES, "web/package-lock.json", "docs/metodologia.md"):
        hashes = index["sha256"].copy()
        del hashes[name]
        with pytest.raises(ValueError, match="incompleto"):
            verify_index(dict(index, sha256=hashes), pointer, set(hashes) | {INDEX}, None)
    for name in ("../outside", "scripts/../outside", "/abs", ".env"):
        hashes = {**index["sha256"], name: "0" * 64}
        with pytest.raises(ValueError, match="não autorizado"):
            verify_index(dict(index, sha256=hashes), pointer, set(hashes) | {INDEX}, None)


@pytest.mark.parametrize("total,accepted", [(1200, True), (2049, False)])
def test_inventory_has_room_to_grow_and_still_has_a_ceiling(backup, tmp_path, total, accepted):
    # O projeto tinha 487 arquivos em 28/12/2026, 120 a mais do que dois dias antes.
    path, _, index, pointer = backup
    extra = {f"docs/crescimento-{i}.md": b"texto" for i in range(total - len(index["sha256"]) - 1)}
    hashes = {**index["sha256"], **{name: hashlib.sha256(text).hexdigest() for name, text in extra.items()}}
    larger = tmp_path / "maior.zip"
    with ZipFile(path) as original, ZipFile(larger, "w") as output:
        for name in original.namelist():
            output.writestr(name, json.dumps({**index, "sha256": hashes}) if name == INDEX else original.read(name))
        for name, text in extra.items():
            output.writestr(name, text)
    digest = hashlib.sha256(larger.read_bytes()).hexdigest()
    if accepted:
        result = restore_backup(larger, tmp_path / "site", digest, expected_commit=index["commit"])
        assert result["snapshot_id"] == pointer["snapshot_id"]
        assert (tmp_path / "site/docs/crescimento-0.md").read_bytes() == b"texto"
    else:
        with pytest.raises(ValueError, match="quantidade inesperada"):
            restore_backup(larger, tmp_path / "site", digest, expected_commit=index["commit"])
        assert not (tmp_path / "site").exists()


def test_reject_altered_code_even_with_new_outer_hash(backup, tmp_path):
    path, _, index, _ = backup
    broken = tmp_path / "alterado.zip"
    with ZipFile(path) as original, ZipFile(broken, "w") as output:
        for name in original.namelist():
            output.writestr(name, b"changed" if name == "web/src/app.js" else original.read(name))
    with pytest.raises(ValueError, match="Checksum divergente"):
        restore_backup(broken, tmp_path / "site", hashlib.sha256(broken.read_bytes()).hexdigest(),
                       expected_commit=index["commit"])
    assert not (tmp_path / "site").exists()


def test_no_downgrade_to_snapshot(backup, tmp_path):
    path, _, index, _ = backup
    legacy = tmp_path / "partial.zip"
    with ZipFile(path) as src, ZipFile(legacy, "w") as output:
        output.writestr(POINTER, src.read(POINTER))
    with pytest.raises(ValueError, match="backup completo"):
        restore_backup(legacy, tmp_path / "site", hashlib.sha256(legacy.read_bytes()).hexdigest(),
                       expected_commit=index["commit"])


def test_old_copies_with_retired_dashboard_remain_restorable(backup, tmp_path):
    path, _, index, pointer = backup
    old = tmp_path / "antigo.zip"
    retired = {name: b"antigo" for name in RETIRED}
    hashes = {**index["sha256"], **{n: hashlib.sha256(c).hexdigest() for n, c in retired.items()}}
    with ZipFile(path) as original, ZipFile(old, "w") as output:
        for name in original.namelist():
            if name != INDEX:
                output.writestr(name, original.read(name))
        for name, content in retired.items():
            output.writestr(name, content)
        output.writestr(INDEX, json.dumps({**index, "sha256": hashes}))
    assert not RETIRED & set(index["sha256"])
    result = restore_backup(old, tmp_path / "site", hashlib.sha256(old.read_bytes()).hexdigest(),
                            expected_commit=index["commit"])
    assert result["snapshot_id"] == pointer["snapshot_id"]
    assert (tmp_path / "site/dashboard/app.py").read_bytes() == b"antigo"


@pytest.mark.parametrize("bases", [["public_accounts"], ["public_accounts", "state_retail", "bank_fees", "pix", "treasury_direct", "state_gdp", "bank_rates_history", "exchange_rates", "state_income", "minimum_wage", "world", "sector_credit", "ibge_calendar", "savings", "informality", "jobs", "credit_states", "bank_rates"]])
def test_copy_made_before_a_new_base_stays_recoverable(backup, tmp_path, bases):
    path, _, index, _ = backup
    removed = {name for base in bases for name in (f"data/extensions/{base}.json", f"observatorio/{base}.py")}
    hashes = {name: sha for name, sha in index["sha256"].items() if name not in removed}
    old = tmp_path / "antigo.zip"
    with ZipFile(path) as original, ZipFile(old, "w") as output:
        for name in original.namelist():
            if name == INDEX:
                output.writestr(name, json.dumps({**index, "sha256": hashes}))
            elif name not in removed:
                output.writestr(name, original.read(name))
    result = restore_backup(old, tmp_path / "site", hashlib.sha256(old.read_bytes()).hexdigest(),
                            expected_commit=index["commit"])
    assert result["snapshot_id"] == index["snapshot_id"]
