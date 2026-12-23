"""Guarda coletas antigas fora do repositório e só depois as retira da versão atual.

`pack` gera um ZIP por coleta com mais de 30 dias e reúne todos em um pacote. `finish` recebe os arquivos baixados de volta
do Drive, compara cada byte com o original e valida a coleta restaurada. Só com --apply as pastas
conferidas saem de data/processed. Qualquer divergência interrompe tudo antes da primeira remoção.
"""

import argparse
from datetime import datetime, timedelta, timezone
import hashlib
from io import BytesIO
import json
import os
from pathlib import Path
import re
import shutil
import sys
from tempfile import TemporaryDirectory
import time
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.snapshot import load_snapshot
from scripts.backup_format import ALLOWED, snapshot_prefix, validate_entries
from scripts.merge_dependencies import collecting, get

DAYS = 30
INDEX = Path("data/archive/index.json")
# Um só arquivo por execução: o Drive limita a quantidade de pedidos, não o tamanho.
BUNDLE = "coletas.zip"
WORKFLOW = "Arquivar coletas antigas"
IDENTIFIER = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")


def read_index(root):
    path = root / INDEX
    return json.loads(path.read_text()) if path.exists() else {"version": 1, "snapshots": []}


def candidates(root, now):
    """Coletas com mais de 30 dias. A publicada, a anterior e pastas fora do padrão ficam."""
    pointer = json.loads((root / "data/processed/latest.json").read_text())
    snapshot_prefix(pointer)
    found = {}
    for path in (root / "data/processed").glob("*/manifest.json"):
        manifest = json.loads(path.read_text())
        name = path.parent.name
        if IDENTIFIER.fullmatch(name) and manifest["snapshot_id"] == name:
            created = datetime.fromisoformat(manifest["created_at"])
            if created.tzinfo is None:
                raise ValueError(f"Data sem fuso horário: {name}")
            found[name] = created
    if pointer["snapshot_id"] not in found:
        raise ValueError("Coleta publicada não encontrada")
    ordered = sorted(found, key=lambda name: (found[name], name))
    keep = {pointer["snapshot_id"], *ordered[-2:]}
    return [(name, found[name]) for name in ordered if name not in keep and found[name] < now - timedelta(days=DAYS)]


def contents(directory):
    files = {}
    for path in sorted(directory.iterdir()):
        if path.is_symlink() or not path.is_file() or path.name not in ALLOWED:
            raise ValueError(f"Arquivo inesperado: {directory.name}/{path.name}")
        files[path.name] = path.read_bytes()
    return files


def pack(root, output, folder, commit, now):
    if not re.fullmatch(r"[0-9]+-[0-9]+", folder) or not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("Identificação da execução inválida")
    output.mkdir(parents=True)
    entries = []
    old = candidates(root, now)
    if not old:
        return entries
    with ZipFile(output / BUNDLE, "w") as bundle:
        for name, created in old:
            date = created.astimezone(timezone.utc).timetuple()[:6]
            buffer = BytesIO()
            with ZipFile(buffer, "w") as archive:
                for file, content in contents(root / "data/processed" / name).items():
                    archive.writestr(ZipInfo(file, date), content, ZIP_DEFLATED, 9)
            raw = buffer.getvalue()
            bundle.writestr(ZipInfo(f"{name}.zip", date), raw, ZIP_STORED)
            entries.append({"snapshot_id": name, "created_at": created.isoformat(), "commit": commit, "folder": folder,
                            "sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw)})
    (output / "index.json").write_text(json.dumps({"version": 1, "snapshots": entries}, indent=1) + "\n")
    return entries


def verify(root, downloaded, entries):
    """Confere o que voltou do Drive contra o original e restaura cada coleta em pasta nova."""
    if {p.name for p in downloaded.iterdir()} != {BUNDLE, "index.json"}:
        raise ValueError("Arquivos baixados não correspondem ao pacote")
    try:
        with ZipFile(downloaded / BUNDLE) as bundle:
            packed = {item: bundle.read(item) for item in validate_entries(bundle.infolist())}
    except BadZipFile as error:
        raise ValueError("Pacote corrompido no Drive") from error
    if set(packed) != {f"{e['snapshot_id']}.zip" for e in entries}:
        raise ValueError("Coletas do pacote não correspondem ao índice")
    for entry in entries:
        name = entry["snapshot_id"]
        raw = packed[f"{name}.zip"]
        if hashlib.sha256(raw).hexdigest() != entry["sha256"]:
            raise ValueError(f"Conteúdo divergente no Drive: {name}")
        with ZipFile(BytesIO(raw)) as archive, TemporaryDirectory() as temporary:
            restored = {item: archive.read(item) for item in validate_entries(archive.infolist())}
            if restored != contents(root / "data/processed" / name):
                raise ValueError(f"Coleta restaurada difere do original: {name}")
            prefix = f"data/processed/{name}"
            target = Path(temporary) / prefix
            target.mkdir(parents=True)
            for item, content in restored.items():
                (target / item).write_bytes(content)
            load_snapshot(Path(temporary), json.dumps({"snapshot_id": name, "path": prefix}))


def finish(root, source, downloaded, now, apply=False):
    if (source / "index.json").read_bytes() != (downloaded / "index.json").read_bytes():
        raise ValueError("Índice divergente no Drive")
    entries = json.loads((source / "index.json").read_text())["snapshots"]
    allowed = {name for name, _ in candidates(root, now)}
    if not entries or not {e["snapshot_id"] for e in entries} <= allowed:
        raise ValueError("A lista de coletas mudou durante a execução")
    verify(root, downloaded, entries)
    if apply:
        index = read_index(root)
        if {e["snapshot_id"] for e in index["snapshots"]} & {e["snapshot_id"] for e in entries}:
            raise ValueError("Coleta já arquivada voltou ao repositório")
        index["snapshots"] += entries
        (root / INDEX).parent.mkdir(parents=True, exist_ok=True)
        (root / INDEX).write_text(json.dumps(index, indent=1) + "\n")
        for entry in entries:
            shutil.rmtree(root / "data/processed" / entry["snapshot_id"])
    return entries


def wait_for_collections(api, attempts=45, pause=60):
    for _ in range(attempts):
        if not [name for name in collecting(api) if name != WORKFLOW]:
            return
        time.sleep(pause)
    raise ValueError("Há coletas em andamento há muito tempo")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("wait")
    one = commands.add_parser("pack")
    one.add_argument("--output", type=Path, required=True)
    one.add_argument("--folder", required=True)
    one.add_argument("--commit", required=True)
    two = commands.add_parser("finish")
    two.add_argument("--source", type=Path, required=True)
    two.add_argument("--downloaded", type=Path, required=True)
    two.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    now = datetime.now(timezone.utc)
    if args.command == "wait":
        return wait_for_collections(get)
    if args.command == "pack":
        entries = pack(ROOT, args.output, args.folder, args.commit, now)
        original = sum(p.stat().st_size for e in entries for p in (ROOT / "data/processed" / e["snapshot_id"]).iterdir())
        print(f"{len(entries)} coletas com mais de {DAYS} dias: {original / 1e6:.0f} MB, "
              f"{sum(e['bytes'] for e in entries) / 1e6:.0f} MB compactados.")
        if "GITHUB_OUTPUT" in os.environ:
            with Path(os.environ["GITHUB_OUTPUT"]).open("a") as output:
                output.write(f"count={len(entries)}\n")
        return None
    entries = finish(ROOT, args.source, args.downloaded, now, args.apply)
    print(f"{len(entries)} coletas conferidas no Drive e restauradas com sucesso. "
          + ("Pastas retiradas da versão atual." if args.apply else "Simulação: nada foi retirado do repositório."))
    return None


if __name__ == "__main__":
    try:
        main()
    except ValueError as error:
        sys.exit(f"Arquivamento interrompido: {error}")
