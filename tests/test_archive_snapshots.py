"""Nenhuma coleta sai do repositório sem uma cópia baixada de volta, idêntica e restaurável."""

from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import shutil
from zipfile import ZipFile

import pytest

from scripts import archive_snapshots as archive

ROOT = Path(__file__).resolve().parents[1]
NOW = datetime(2026, 12, 23, 12, tzinfo=timezone.utc)
COMMIT = "a" * 40
IDS = [f"{n:08d}-0000-4000-8000-000000000000" for n in range(5)]


@pytest.fixture
def root(tmp_path, monkeypatch):
    base = tmp_path / "repo/data/processed"
    for name, days in zip(IDS, (90, 45, 31, 29, 0), strict=True):
        folder = base / name
        folder.mkdir(parents=True)
        created = (NOW - timedelta(days=days)).isoformat()
        (folder / "manifest.json").write_text(json.dumps({"snapshot_id": name, "created_at": created}))
        (folder / "analytics.csv").write_text(f"valor\n{days}\n")
    (base / "latest.json").write_text(json.dumps({"snapshot_id": IDS[4], "path": f"data/processed/{IDS[4]}"}))
    # A validação completa é exercitada com a coleta real em outro teste.
    monkeypatch.setattr(archive, "load_snapshot", lambda *_: None)
    return tmp_path / "repo"


def names(root):
    return [name for name, _ in archive.candidates(root, NOW)]


def folders(root):
    return sorted(p.name for p in (root / "data/processed").iterdir() if p.is_dir())


def prepare(root, tmp_path):
    source, downloaded = tmp_path / "archive", tmp_path / "downloaded"
    archive.pack(root, source, "123-1", COMMIT, NOW)
    shutil.copytree(source, downloaded)
    return source, downloaded


def test_only_old_snapshots_are_candidates(root):
    assert names(root) == IDS[:3]


def test_published_previous_and_unusual_folders_stay(root):
    base = root / "data/processed"
    (base / "latest.json").write_text(json.dumps({"snapshot_id": IDS[0], "path": f"data/processed/{IDS[0]}"}))
    shutil.copytree(base / IDS[1], base / "current")
    assert names(root) == IDS[1:3]
    for name in IDS[3:]:
        shutil.rmtree(base / name)
    assert names(root) == []


def test_simulation_keeps_everything_and_apply_removes_only_the_verified(root, tmp_path):
    source, downloaded = prepare(root, tmp_path)
    # Um arquivo por coleta esbarrava no limite de pedidos do Drive.
    assert sorted(p.name for p in source.iterdir()) == ["coletas.zip", "index.json"]
    assert len(archive.finish(root, source, downloaded, NOW)) == 3
    assert folders(root) == IDS and not (root / archive.INDEX).exists()
    archive.finish(root, source, downloaded, NOW, apply=True)
    assert folders(root) == IDS[3:]
    index = json.loads((root / archive.INDEX).read_text())["snapshots"]
    assert [e["snapshot_id"] for e in index] == IDS[:3]
    assert {(e["folder"], e["commit"]) for e in index} == {("123-1", COMMIT)}
    assert archive.pack(root, tmp_path / "again", "124-1", COMMIT, NOW) == []


def corrupt(path):
    raw = bytearray(path.read_bytes())
    raw[len(raw) // 2] ^= 1
    path.write_bytes(raw)


def rewrite(path, name, content):
    """Pacote íntegro, mas com uma coleta ausente ou trocada."""
    with ZipFile(path) as bundle:
        items = {item: bundle.read(item) for item in bundle.namelist()}
    items.pop(f"{name}.zip")
    if content is not None:
        items[f"{name}.zip"] = content
    with ZipFile(path, "w") as bundle:
        for item, raw in items.items():
            bundle.writestr(item, raw)


@pytest.mark.parametrize("damage", [
    lambda root, down: corrupt(down / archive.BUNDLE),
    lambda root, down: (down / archive.BUNDLE).unlink(),
    lambda root, down: rewrite(down / archive.BUNDLE, IDS[2], None),
    lambda root, down: rewrite(down / archive.BUNDLE, IDS[1], b"outro conteudo"),
    lambda root, down: (down / "outro.zip").write_bytes(b"x"),
    lambda root, down: (down / "index.json").write_text("{}"),
    lambda root, down: (root / "data/processed" / IDS[2] / "analytics.csv").write_text("mudou"),
    lambda root, down: shutil.rmtree(root / "data/processed" / IDS[0]),
])
def test_any_difference_stops_before_the_first_removal(root, tmp_path, damage):
    source, downloaded = prepare(root, tmp_path)
    damage(root, downloaded)
    before = folders(root)
    with pytest.raises(ValueError):
        archive.finish(root, source, downloaded, NOW, apply=True)
    assert folders(root) == before and not (root / archive.INDEX).exists()


def test_failed_restoration_stops_the_removal(root, tmp_path, monkeypatch):
    source, downloaded = prepare(root, tmp_path)

    def broken(*_):
        raise ValueError("Checksum divergente")
    monkeypatch.setattr(archive, "load_snapshot", broken)
    with pytest.raises(ValueError, match="Checksum"):
        archive.finish(root, source, downloaded, NOW, apply=True)
    assert folders(root) == IDS


def test_unexpected_file_is_not_archived(root, tmp_path):
    (root / "data/processed" / IDS[0] / "segredo.txt").write_text("x")
    with pytest.raises(ValueError, match="inesperado"):
        archive.pack(root, tmp_path / "archive", "123-1", COMMIT, NOW)


def test_real_snapshot_survives_the_round_trip(tmp_path):
    pointer = json.loads((ROOT / "data/processed/latest.json").read_text())
    name, root = pointer["snapshot_id"], tmp_path / "repo"
    shutil.copytree(ROOT / pointer["path"], root / pointer["path"])
    for i, other in enumerate(IDS[:2]):
        folder = root / "data/processed" / other
        folder.mkdir()
        created = (NOW + timedelta(days=100 + i)).isoformat()
        (folder / "manifest.json").write_text(json.dumps({"snapshot_id": other, "created_at": created}))
    (root / "data/processed/latest.json").write_text(json.dumps({"snapshot_id": IDS[1], "path": f"data/processed/{IDS[1]}"}))
    later = NOW + timedelta(days=5000)
    # Mantém só a coleta real entre as candidatas: as duas mais novas ficam protegidas.
    source, downloaded = tmp_path / "archive", tmp_path / "downloaded"
    archive.pack(root, source, "123-1", COMMIT, later)
    shutil.copytree(source, downloaded)
    assert [e["snapshot_id"] for e in archive.finish(root, source, downloaded, later)] == [name]


def test_waits_for_active_collections_but_not_for_itself(monkeypatch):
    answers = [["Coleta", archive.WORKFLOW], [archive.WORKFLOW]]
    monkeypatch.setattr(archive, "collecting", lambda _: answers.pop(0))
    archive.wait_for_collections(None, attempts=2, pause=0)
    assert answers == []
    monkeypatch.setattr(archive, "collecting", lambda _: ["Coleta"])
    with pytest.raises(ValueError):
        archive.wait_for_collections(None, attempts=2, pause=0)


def test_workflow_uses_its_own_drive_folder_and_the_real_name():
    text = (ROOT / ".github/workflows/update-archive.yml").read_text(encoding="utf-8")
    assert text.startswith(f"name: {archive.WORKFLOW}\n")
    assert "backup:Observatorio-Credito-Brasil-Historico/" in text
    assert "delete" not in text and "rmdir" not in text and "purge" not in text
