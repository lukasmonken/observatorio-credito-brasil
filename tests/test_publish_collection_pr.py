"""A publicação da coleta não deixa proposta nem branch sem dono. gh e git são simulados."""

import os
from pathlib import Path
import subprocess
import sys

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/publish_collection_pr.sh"
BRANCH = "coletas/focus-77-2"
PR = "https://github.com/dono/repo/pull/9"
DELETE = f"api --method DELETE repos/dono/repo/git/refs/heads/{BRANCH}"

GIT = r"""
import os, sys
a = sys.argv[1:]
if a[:3] == ["diff", "--cached", "--quiet"]: sys.exit(1)
if a[:2] == ["diff", "--cached"]: sys.stdout.write(os.environ.get("STAGED", "data/focus/expectations.json").replace(",", "\0") + "\0")
if a[0] == "push" and os.environ["SCENARIO"] == "push": sys.exit(4)
if a[0] == "rev-parse": print("abc")
"""
GH = r"""
import json, os, sys
a = sys.argv[1:]
s = os.environ["SCENARIO"]
folder = os.environ["FAKE_LOG"]
with open(folder, "a") as f: f.write(" ".join(a) + "\n")
def flag(name): return os.path.exists(folder + name)
def mark(name): open(folder + name, "w").close()
if a[:2] == ["pr", "create"]:
    if s in ("create", "create-lost"): sys.exit(6)
    print(os.environ["PR"])
elif a[:2] == ["pr", "list"]:
    if s == "create-lost": print(os.environ["PR"])
elif a[:2] == ["pr", "view"]:
    state = "MERGED" if flag("merged") or s == "merged-late" else "CLOSED" if s == "closed" else "OPEN"
    if a[-2:] == ["--jq", ".state"]: print(state)
    elif s == "merged-late": sys.exit(1)
    else: print(json.dumps({"state": state, "headRefOid": "outro" if s == "foreign" else "abc",
                            "mergeStateStatus": "DIRTY" if s == "conflict" else "CLEAN"}))
elif a[:2] == ["pr", "checks"]:
    if s == "timeout": sys.exit(8)
    result = "FAILURE" if s == "rejected" else "SUCCESS"
    print(json.dumps([{"workflow": "Verificar aplicação", "name": "test", "state": result},
                      {"workflow": "Publicar dashboard no GitHub Pages", "name": "build", "state": "SUCCESS"}]))
elif a[:2] == ["pr", "merge"]: mark("merged")
elif a[:2] == ["pr", "close"] and s == "conflict": sys.exit(1)
elif a[0] == "api" and os.environ.get("DELETE_FAILS"): sys.exit(1)
"""


@pytest.fixture
def publish(tmp_path):
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    for name, body in (("git", GIT), ("gh", GH), ("sleep", "")):
        command = bin_dir / name
        command.write_text(f"#!{sys.executable} -S\n{body}")
        command.chmod(0o700)

    def run(scenario, *args, **extra):
        log = tmp_path / "log"
        env = {"PATH": f"{bin_dir}:{os.environ['PATH']}", "SCENARIO": scenario, "FAKE_LOG": str(log), "PR": PR,
               "GITHUB_RUN_ID": "77", "GITHUB_RUN_ATTEMPT": "2", "GITHUB_REPOSITORY": "dono/repo",
               "GITHUB_SERVER_URL": "https://github.com", "PYTHONUTF8": "1", **extra}
        result = subprocess.run(["bash", str(SCRIPT), *(args or ("focus",))], env=env, cwd=tmp_path,  # noqa: S603, S607
                                capture_output=True, text=True, timeout=60)
        calls = log.read_text().splitlines() if log.exists() else []
        # Em nenhum cenário outra proposta ou branch é tocada.
        assert all(c.startswith(f"pr close {PR} ") for c in calls if c.startswith("pr close"))
        assert all(c == DELETE.replace("focus", args[0] if args else "focus") for c in calls if c.startswith("api"))
        return result, calls

    return run


def closed(calls):
    return any(c.startswith("pr close") for c in calls)


@pytest.mark.parametrize("extra", [{}, {"DELETE_FAILS": "1"}])
def test_success_deletes_branch_and_tolerates_failure(publish, extra):
    result, calls = publish("ok", **extra)
    assert result.returncode == 0, result.stderr
    assert calls[-1] == DELETE and not closed(calls)
    assert any(c.startswith("pr merge") for c in calls)


@pytest.mark.parametrize("scenario,code", [
    ("rejected", 1), ("conflict", 1), ("timeout", 1), ("foreign", 1), ("create-lost", 6),
])
def test_failure_closes_own_pr_and_deletes_branch(publish, scenario, code):
    result, calls = publish(scenario)
    assert result.returncode == code
    assert closed(calls) and calls[-1] == DELETE
    assert not any(c.startswith("pr merge") for c in calls)


@pytest.mark.parametrize("scenario,code", [("create", 6), ("push", 4), ("closed", 1), ("merged-late", 1)])
def test_without_open_pr_only_deletes_branch(publish, scenario, code):
    result, calls = publish(scenario)
    assert result.returncode == code
    assert not closed(calls) and calls[-1] == DELETE


def test_out_of_scope_file_stops_before_any_remote_call(publish):
    result, calls = publish("ok", STAGED="web/src/app.js")
    assert result.returncode == 1 and calls == []




def test_dependencies_accept_only_the_exact_files(publish):
    args = ("dependencies", "Atualizar bibliotecas do site", "#216")
    result, calls = publish("ok", *args, STAGED="web/package.json,web/package-lock.json")
    assert result.returncode == 0, result.stderr
    created = next(c for c in calls if c.startswith("pr create"))
    assert "--title Atualizar bibliotecas do site" in created and "#216" in created
    log = calls[:]
    for path in ("web/package.json.bak", "web/build.mjs", "requirements-novo.txt", ".github/workflows/ci.yml"):
        result, calls = publish("ok", *args, STAGED=path)
        assert result.returncode == 1 and calls == log


def test_archive_touches_only_snapshots_and_its_index(publish):
    result, calls = publish("ok", "archive", STAGED="data/archive/index.json,data/processed/antiga/manifest.json")
    assert result.returncode == 0, result.stderr
    assert any("--title Arquivar coletas antigas no Google Drive" in c for c in calls)
    log = calls[:]
    result, calls = publish("ok", "archive", STAGED="data/focus/latest.json")
    assert result.returncode == 1 and calls == log
