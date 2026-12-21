"""Recupera um backup validado em diretório novo, sem alterar a base publicada."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import sys
from tempfile import TemporaryDirectory
from unittest.mock import patch
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.snapshot import load_snapshot
from scripts.backup_format import (
    ALLOWED, INDEX, MAX_BYTES, POINTER, snapshot_prefix, validate_entries, verify_index,
)


def _extract(archive, stage, expected_commit):
    names = validate_entries(archive.infolist())
    if POINTER not in names:
        raise ValueError("Ponteiro ausente")
    pointer = json.loads(archive.read(POINTER))
    prefix = snapshot_prefix(pointer)
    index = None
    if INDEX in names:
        index = json.loads(archive.read(INDEX))
        verify_index(index, pointer, names, expected_commit)
    else:
        if expected_commit is not None:
            raise ValueError("A recuperação do Pages exige um backup completo")
        if not names <= {POINTER} | {f"{prefix}/{name}" for name in ALLOWED}:
            raise ValueError("Arquivo não autorizado no backup")
    for name in names:
        content = archive.read(name)
        if index is not None and name != INDEX:
            if hashlib.sha256(content).hexdigest() != index["sha256"][name]:
                raise ValueError(f"Checksum divergente: {name}")
        target = stage / name
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("xb") as output:
            output.write(content)
    return index


def restore_backup(archive_path: Path, destination: Path, expected_sha256: str, *, expected_commit=None):
    if not re.fullmatch(r"[a-fA-F0-9]{64}", expected_sha256):
        raise ValueError("SHA256 inválido")
    if archive_path.stat().st_size > MAX_BYTES:
        raise ValueError("Backup excede o limite de 256 MiB")
    if hashlib.sha256(archive_path.read_bytes()).hexdigest() != expected_sha256.lower():
        raise ValueError("SHA256 do backup divergente")
    if destination.exists() or destination.is_symlink():
        raise FileExistsError("Escolha um diretório novo para recuperação")
    destination.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=destination.parent) as temporary:
        stage = Path(temporary) / "restored"
        stage.mkdir()
        with ZipFile(archive_path) as archive:
            index = _extract(archive, stage, expected_commit)
        _, _, _, manifest = load_snapshot(stage)
        if index is not None:
            from scripts.backup_validation import validate_supplements
            validate_supplements(stage, manifest["snapshot_id"])
        # Reserva o destino exclusivamente. Uma falha nunca apaga uma pasta preexistente.
        destination.mkdir()
        try:
            shutil.copytree(stage, destination, dirs_exist_ok=True)
            if index is None:
                load_snapshot(destination)
            else:
                for name, digest in index["sha256"].items():
                    if hashlib.sha256((destination / name).read_bytes()).hexdigest() != digest:
                        raise ValueError(f"Falha na cópia de {name}")
        except Exception:
            shutil.rmtree(destination)
            raise
    return {
        "snapshot_id": manifest["snapshot_id"], "rows": manifest["rows"],
        "series": manifest["series"], "sha256": expected_sha256.lower(),
        "version": 2 if index is not None else 1,
        "commit": index["commit"] if index is not None else None,
    }


def check_dashboard(restored_root: Path):
    from streamlit.testing.v1 import AppTest

    # A aplicação atual usa exclusivamente a base recuperada neste teste.
    with TemporaryDirectory() as temporary:
        root = Path(temporary)
        shutil.copytree(restored_root / "data", root / "data")
        shutil.copytree(ROOT / "docs", root / "docs")
        with patch("observatorio.config.ROOT", root):
            app = AppTest.from_file(str(ROOT / "dashboard/app.py"), default_timeout=60).run()
            if app.exception or app.error or not app.sidebar.radio:
                raise ValueError("Dashboard não carregou a base recuperada")
            pages = list(app.sidebar.radio[0].options)
            for page in pages:
                app.sidebar.radio[0].set_value(page).run()
                if app.exception or app.error:
                    raise ValueError(f"Falha na página recuperada: {page}")
    return len(pages)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--destination", type=Path, required=True)
    parser.add_argument("--sha256", required=True)
    parser.add_argument("--expected-commit", help="Exigir o ZIP completo deste commit Git")
    parser.add_argument("--check-dashboard", action="store_true")
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    result = restore_backup(args.archive, args.destination, args.sha256, expected_commit=args.expected_commit)
    if args.check_dashboard:
        result["dashboard_pages_checked"] = check_dashboard(args.destination)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(result, indent=2))
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
