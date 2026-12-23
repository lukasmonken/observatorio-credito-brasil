"""Só versões menores, vindas intactas do Dependabot e aprovadas nos testes, são integradas."""

import copy
import json
from pathlib import Path

import pytest

from scripts import merge_dependencies as deps

ROOT = Path(__file__).resolve().parents[1]
HASH = " --hash=sha256:" + "a" * 64


def proposal(number=1, ref="dependabot/pip/python-1", **changes):
    repo = {"full_name": "dono/repo"}
    return {"number": number, "draft": False, "user": {"login": deps.BOT}, "base": {"ref": "main", "repo": repo},
            "head": {"ref": ref, "sha": f"sha{number}", "repo": repo}, **changes}


def api(*pulls, commits=None, runs=None, active=()):
    def get(path):
        if path.startswith("actions/runs?"):
            return {"workflow_runs": [{"name": name, "path": f".github/workflows/{name}.yml"}
                                      for name, status in active if f"status={status}&" in path]}
        if path.startswith("pulls?"):
            return list(pulls)
        if "/commits?" in path:
            number = path.split("/")[1]
            return commits if commits is not None else [commit(f"sha{number}")]
        return {"check_runs": runs if runs is not None else [run("test"), run("build")]}
    return get


def commit(sha, login=deps.BOT, verified=True):
    return {"sha": sha, "author": {"login": login} if login else None, "commit": {"verification": {"verified": verified}}}


def run(name, conclusion="success", status="completed", app="github-actions"):
    return {"name": name, "conclusion": conclusion, "status": status, "app": {"slug": app}}


def test_oldest_eligible_proposal_is_chosen():
    chosen, notes = deps.select(api(proposal(9, "dependabot/npm_and_yarn/web/web-1"), proposal(4),
                                    proposal(2, "dependabot/github_actions/actions-1"),
                                    proposal(1, user={"login": "outra-pessoa"})))
    assert chosen == {"number": 4, "sha": "sha4", "title": "Atualizar bibliotecas Python"}
    assert notes == ["#2: depende de revisão manual", "#4: pode ser integrada", "#9: pode ser integrada"]
    assert deps.select(api()) == (None, [])


@pytest.mark.parametrize("pr,options", [
    (proposal(draft=True), {}),
    (proposal(head={"ref": "dependabot/pip/x", "sha": "sha1", "repo": {"full_name": "fork/repo"}}), {}),
    (proposal(head={"ref": "dependabot/pip/x", "sha": "sha1", "repo": None}), {}),
    (proposal(), {"commits": [commit("sha1"), commit("sha2", "outra-pessoa")]}),
    (proposal(), {"commits": [commit("sha1", login=None)]}),
    (proposal(), {"commits": [commit("sha1", verified=False)]}),
    (proposal(), {"commits": [commit("outro")]}),
    (proposal(), {"commits": []}),
    (proposal(), {"runs": [run("test")]}),
    (proposal(), {"runs": [run("test"), run("build", app="outro-app")]}),
    (proposal(), {"runs": [run("test"), run("build", None, "in_progress")]}),
    (proposal(), {"runs": [run("test"), run("test", "failure"), run("build")]}),
])
def test_doubtful_proposals_wait(pr, options):
    assert deps.select(api(pr, **options))[0] is None


@pytest.mark.parametrize("name,status,waits", [
    ("update-data", "in_progress", True), ("update-focus", "queued", True), ("update-ifdata", "pending", True),
    ("update-dependencies", "in_progress", False), ("monitor-pages", "in_progress", False),
])
def test_waits_while_a_collection_is_active(name, status, waits):
    chosen, notes = deps.select(api(proposal(), active=[(name, status)]))
    assert (chosen is None) is waits
    assert (f"Coleta em andamento: {name}. A integração fica para a próxima execução." in notes) is waits


def test_every_publisher_is_recognized_as_a_collection():
    workflows = ROOT / ".github/workflows"
    publishers = [p.name for p in workflows.glob("*.yml") if "bash scripts/publish_collection_pr.sh" in p.read_text()]
    assert publishers and all(name.startswith("update-") for name in publishers)


@pytest.mark.parametrize("old,new,ok", [
    ("1.2.3", "1.2.4", True), ("1.9.0", "1.10.0", True), ("0.17.7", "0.18.0", True), ("2026.10.23", "2026.11.2", True),
    ("1.9.9", "2.0.0", False), ("1.2.3", "1.2.2", False), ("1.2.3", "1.3.0rc1", False), ("1.2.3", "^1.3.0", False),
])
def test_small_step(old, new, ok):
    assert deps.small_step(old, new) is ok


def test_requirements_change_only_versions():
    old = f"-r requirements.txt\n# nota\npandas==3.1.2\npsycopg[binary]==3.3.6\nrequests==2.34.2{HASH}\n"
    deps.check_requirements(old, old.replace("3.1.2", "3.2.0").replace("3.3.6", "3.3.7"))
    deps.check_requirements(old, old.replace("2.34.2" + HASH, "2.35.0" + HASH.replace("a" * 64, "b" * 64)))
    for new in (old + "novo==1.0\n", old.replace("pandas==3.1.2", "pandaz==3.1.3"), old.replace("3.1.2", "4.0.0"),
                old.replace("# nota", "--index-url https://exemplo.test"), old.replace("2.34.2" + HASH, "2.35.0"),
                old.replace("pandas==3.1.2", "pandas==3.1.3 --index-url https://exemplo.test"),
                old.replace("pandas==3.1.2", "pandas @ https://exemplo.test/p.whl")):
        with pytest.raises(ValueError):
            deps.check_requirements(old, new)


@pytest.fixture
def site():
    return {path: json.loads((ROOT / path).read_text()) for path in (deps.PACKAGE, deps.LOCK)}


def verify(old, new):
    deps.check(list(new), lambda revision, path: json.dumps((old if revision else new)[path]))


def bumped(site):
    new = copy.deepcopy(site)
    name = "@playwright/test"
    major, minor, *_ = new[deps.PACKAGE]["devDependencies"][name].split(".")
    version = f"{major}.{int(minor) + 1}.0"
    new[deps.PACKAGE]["devDependencies"][name] = version
    new[deps.LOCK]["packages"][""]["devDependencies"][name] = version
    new[deps.LOCK]["packages"]["node_modules/" + name]["version"] = version
    return new


def test_site_update_is_accepted(site):
    verify(site, bumped(site))


@pytest.mark.parametrize("change,message", [
    (lambda p, k: p["scripts"].update(test="outro"), "configuração"),
    (lambda p, k: p["dependencies"].update(novo="1.0.0"), "lista"),
    (lambda p, k: p["devDependencies"].update({"@playwright/test": "99.0.0"}), "fora do padrão"),
    (lambda p, k: k["packages"][""]["devDependencies"].update({"@playwright/test": "1.0.0"}), "divergem"),
    (lambda p, k: k["packages"]["node_modules/@playwright/test"].update(resolved="https://exemplo.test/x.tgz"), "Origem"),
    (lambda p, k: k["packages"]["node_modules/@playwright/test"].pop("integrity"), "Origem"),
    (lambda p, k: k["packages"]["node_modules/@playwright/test"].update(hasInstallScript=True), "script"),
])
def test_suspicious_site_changes_are_refused(site, change, message):
    new = bumped(site)
    change(new[deps.PACKAGE], new[deps.LOCK])
    with pytest.raises(ValueError, match=message):
        verify(site, new)


def test_other_files_and_empty_changes_are_refused():
    for paths in ([], ["scripts/backup_data.py"], [".github/workflows/ci.yml"], ["docs/requirements.txt"]):
        with pytest.raises(ValueError):
            deps.check(paths, lambda *_: "")


def test_workflow_verifies_before_using_the_app_key():
    text = (ROOT / ".github/workflows/update-dependencies.yml").read_text(encoding="utf-8")
    assert "pull_request" not in text.split("permissions:")[0]
    assert text.index("merge_dependencies.py check") < text.index("COLLECTOR_APP_PRIVATE_KEY")
    assert "write" not in text.split("permissions:")[1].split("jobs:")[0]
