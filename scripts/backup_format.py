"""Formato do ZIP completo. Somente arquivos públicos da revisão Git selecionada."""

import hashlib
from io import BytesIO
import json
from pathlib import Path
import re
import shutil
import stat
import subprocess
from zipfile import ZipFile

INDEX = "backup.json"
POINTER = "data/processed/latest.json"
MAX_BYTES = 256 * 1024 * 1024
# Só barra um ZIP absurdo. O tamanho total é limitado por MAX_BYTES.
MAX_FILES = 2048
ALLOWED = {
    "analytics.csv", "catalog.csv", "catalog.json", "coverage.csv",
    "latest.csv", "quality.csv", "manifest.json",
    "revision_history.csv", "revision_history.json",
}
# Sem .git, credenciais, caches, pacotes instalados ou saídas de build.
CORE = {
    "LICENSE", "README.md", "catalog.json", "pyproject.toml",
    "requirements.txt", "requirements-update.txt", "requirements-dev.txt",
    "requirements-http.txt", "requirements-treasury.txt",
    "scripts/update_regional.py", "docs/metodologia.md", "observatorio/focus.py",
    "observatorio/ifdata.py", "observatorio/treasury.py", "observatorio/inflation_detail.py",
    "scripts/build_pages_data.py", "scripts/restore_backup.py",
    "scripts/backup_data.py", "scripts/backup_format.py", "scripts/backup_validation.py",
    "observatorio/snapshot.py",
    "observatorio/export_columns.json", "observatorio/interpretations.json",
    "observatorio/panorama.json", "web/build.mjs", "web/excel-globals.js",
    "web/package.json", "web/package-lock.json", "web/index.html", "web/panorama.png",
    "web/src/app.js", "web/src/style.css", "web/tests/parity.py",
    "observatorio/extensions.py", "observatorio/comex.py", "observatorio/housing.py",
    "observatorio/credit_detail.py", "supabase/account.sql", "supabase/functions/conta/index.ts",
    "web/src/account.js", "web/src/extensions.js", "web/src/housing.js", "web/src/comex.js",
    "web/src/credit_detail.js", "web/src/inflation-detail.js", "web/src/share.js",
    "web/recovery/playwright.config.mjs", "web/recovery/pages.spec.mjs",
}
OTHER_SOURCE = re.compile(
    r"observatorio/[a-z0-9_]+\.py|scripts/[a-z0-9_]+\.py|scripts/publish_collection_pr\.sh"
    r"|tests/test_[a-z0-9_]+\.py|sql/[a-z0-9_]+\.sql|docs/[a-z0-9_-]+\.md"
    r"|docs/evidencias/[0-9-]+/[a-z0-9_-]+\.csv"
    r"|web/src/[a-z0-9_-]+\.(js|css)|web/(tests|live)/[a-z0-9_-]+(\.spec|\.test)?\.mjs"
    r"|web/playwright(\.live)?\.config\.mjs|web/share-card\.html"
    r"|\.github/(dependabot|workflows/[a-z0-9_-]+)\.yml|\.gitignore|data/archive/index\.json"
)
# Painel local aposentado. Só cópias antigas ainda trazem estes arquivos.
RETIRED = {"dashboard/app.py", "dashboard/styles.css", ".streamlit/config.toml"}


def snapshot_prefix(pointer):
    sid = pointer.get("snapshot_id") if isinstance(pointer, dict) else None
    if not isinstance(sid, str) or not re.fullmatch(r"[A-Za-z0-9_-]+", sid):
        raise ValueError("Identificador de snapshot inválido")
    prefix = f"data/processed/{sid}"
    if pointer.get("path") != prefix:
        raise ValueError("Caminho do snapshot inválido")
    return prefix


def validate_entries(entries):
    names = {item.filename for item in entries}
    if len(names) != len(entries) or len(names) > MAX_FILES:
        raise ValueError("Arquivos duplicados ou quantidade inesperada")
    if sum(item.file_size for item in entries) > MAX_BYTES:
        raise ValueError("Conteúdo descompactado excede 256 MiB")
    for item in entries:
        if (item.is_dir() or item.orig_filename != item.filename
                or stat.S_IFMT(item.external_attr >> 16) not in (0, stat.S_IFREG)):
            raise ValueError("Tipo de arquivo não autorizado no backup")
    return names


def required_files(prefix):
    from scripts.backup_validation import EXTRA_FILES

    return CORE | set(EXTRA_FILES) | {POINTER} | {f"{prefix}/{name}" for name in ALLOWED}


def predating(hashes):
    """Bases criadas depois da cópia: nem o arquivo nem o código que a lê estão no inventário."""
    from observatorio.extensions import ADDED

    return {name for name, reader in ADDED.items() if name not in hashes and reader not in hashes}


def verify_index(index, pointer, names, expected_commit):
    if not isinstance(index, dict) or index.get("version") != 2:
        raise ValueError("Formato de backup desconhecido")
    commit = index.get("commit")
    if not isinstance(commit, str) or not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("Commit de origem inválido")
    if expected_commit is not None and expected_commit != commit:
        raise ValueError("Commit divergente do backup esperado")
    required = required_files(snapshot_prefix(pointer))
    hashes = index.get("sha256")
    if (index.get("snapshot_id") != pointer["snapshot_id"]
            or not isinstance(hashes, dict) or set(hashes) != names - {INDEX}
            or not required - predating(hashes) <= set(hashes)):
        raise ValueError("Backup completo com inventário incompleto ou divergente")
    # O índice é parte do ZIP. Ele não pode conceder permissão a caminhos novos.
    if any(not OTHER_SOURCE.fullmatch(name) for name in set(hashes) - required - RETIRED):
        raise ValueError("Arquivo não autorizado no backup")


def stage_commit(root: Path, stage: Path):
    from scripts.backup_validation import validate_supplements
    from observatorio.snapshot import load_snapshot

    git = shutil.which("git")
    if not git:
        raise RuntimeError("Git é necessário para gerar o backup completo")

    def read_git(*args):
        return subprocess.run(  # noqa: S603 - argumentos separados, sem shell
            [git, "-C", str(root), "--literal-pathspecs", *args],
            stdout=subprocess.PIPE, check=True, timeout=120,
        ).stdout

    # A revisão é resolvida uma única vez. Nunca misturar arquivos locais à cópia.
    if Path(read_git("rev-parse", "--show-toplevel").decode().strip()).resolve() != root.resolve():
        raise ValueError("O projeto precisa ser a raiz da revisão Git")
    commit = read_git("rev-parse", "--verify", "HEAD").decode().strip()
    pointer = json.loads(read_git("show", f"{commit}:{POINTER}"))
    required = required_files(snapshot_prefix(pointer))
    tracked = set(read_git("ls-tree", "-r", "-z", "--name-only", commit).decode().split("\0"))
    if missing := required - tracked:
        raise ValueError(f"Revisão incompleta para backup: {sorted(missing)}")
    selected = required | {name for name in tracked if OTHER_SOURCE.fullmatch(name)}
    if len(selected) + 1 > MAX_FILES:
        raise ValueError("Inventário excede o limite do backup")
    blob = read_git("archive", "--format=zip", "-0", commit, "--", *sorted(selected))
    hashes = {}
    with ZipFile(BytesIO(blob)) as archive:
        files = [entry for entry in archive.infolist() if not entry.is_dir()]
        if validate_entries(files) != selected:
            raise ValueError("Arquivos exportados não correspondem ao commit")
        for entry in files:
            content = archive.read(entry)
            target = stage / entry.filename
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(content)
            hashes[entry.filename] = hashlib.sha256(content).hexdigest()
    index = {"version": 2, "commit": commit, "snapshot_id": pointer["snapshot_id"], "sha256": hashes}
    verify_index(index, pointer, selected | {INDEX}, commit)
    (stage / INDEX).write_text(json.dumps(index, sort_keys=True, indent=2) + "\n")
    load_snapshot(stage)
    validate_supplements(stage, pointer["snapshot_id"])
