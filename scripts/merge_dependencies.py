"""Escolhe e confere atualizações pequenas do Dependabot antes da integração automática.

`select` só lê a API e indica a proposta mais antiga que pode ser integrada. `check` confere
o que ficou preparado no Git: só versões, só nos arquivos de dependências. Sem dependências externas.
"""

import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.request import Request, urlopen

BOT = "dependabot[bot]"
# As propostas de GitHub Actions ficam de fora: elas alteram rotinas com acesso a credenciais.
BRANCHES = {"dependabot/pip/": "Atualizar bibliotecas Python",
            "dependabot/npm_and_yarn/web/": "Atualizar bibliotecas do site"}
CHECKS = {"test", "build"}
REQUIREMENTS = re.compile(r"requirements(-[a-z]+)?\.txt")
PACKAGE, LOCK = "web/package.json", "web/package-lock.json"
PIN = re.compile(r"([A-Za-z0-9._\[\]-]+)==(\d+(?:\.\d+)*)((?: --hash=sha256:[0-9a-f]{64})*)")
RELEASE = re.compile(r"\d+(\.\d+)*")
SECTIONS = ("dependencies", "devDependencies")


# --- Escolha da proposta -------------------------------------------------------------------

def get(path):
    request = Request(f"https://api.github.com/repos/{os.environ['GITHUB_REPOSITORY']}/{path}",  # noqa: S310
                      headers={"Authorization": f"Bearer {os.environ['GITHUB_TOKEN']}",
                               "Accept": "application/vnd.github+json"})
    with urlopen(request, timeout=30) as response:  # noqa: S310 - endereço fixo da API
        return json.load(response)


def refusal(pr, api):
    """Motivo para não integrar, ou None. Só confia em propostas intactas do Dependabot."""
    head = pr["head"]
    if not head["repo"] or head["repo"]["full_name"] != pr["base"]["repo"]["full_name"] or pr["base"]["ref"] != "main":
        return "origem inesperada"
    if pr["draft"]:
        return "rascunho"
    if not any(head["ref"].startswith(prefix) for prefix in BRANCHES):
        return "depende de revisão manual"
    commits = api(f"pulls/{pr['number']}/commits?per_page=100")
    for commit in commits:
        if (commit.get("author") or {}).get("login") != BOT or not commit["commit"]["verification"]["verified"]:
            return "tem alterações de outra autoria"
    if not commits or commits[-1]["sha"] != head["sha"]:
        return "mudou durante a leitura"
    runs = [r for r in api(f"commits/{head['sha']}/check-runs?per_page=100")["check_runs"]
            if r["app"]["slug"] == "github-actions" and r["name"] in CHECKS]
    if any(r["status"] != "completed" for r in runs) or {r["name"] for r in runs} != CHECKS:
        return "testes em andamento"
    if any(r["conclusion"] != "success" for r in runs):
        return "testes reprovados"
    return None


def collecting(api):
    """Coletas ativas na main. Mudar a base no meio de uma delas impediria a sua publicação."""
    runs = [run for status in ("in_progress", "queued", "pending", "waiting")
            for run in api(f"actions/runs?branch=main&status={status}&per_page=100")["workflow_runs"]]
    return sorted({run["name"] for run in runs if run["path"].startswith(".github/workflows/update-")
                   and not run["path"].startswith(".github/workflows/update-dependencies.yml")})


def select(api):
    active = collecting(api)
    if active:
        return None, [f"Coleta em andamento: {name}. A integração fica para a próxima execução." for name in active]
    chosen, notes = None, []
    pulls = [p for p in api("pulls?state=open&base=main&per_page=100") if p["user"]["login"] == BOT]
    for pr in sorted(pulls, key=lambda p: p["number"]):
        reason = refusal(pr, api)
        notes.append(f"#{pr['number']}: {reason or 'pode ser integrada'}")
        if reason is None and chosen is None:
            title = next(t for prefix, t in BRANCHES.items() if pr["head"]["ref"].startswith(prefix))
            chosen = {"number": pr["number"], "sha": pr["head"]["sha"], "title": title}
    return chosen, notes


# --- Conferência do conteúdo ---------------------------------------------------------------

def small_step(old, new):
    """Versão final mais nova, com o mesmo primeiro número."""
    if not (RELEASE.fullmatch(old) and RELEASE.fullmatch(new)):
        return False
    before, after = ([int(n) for n in v.split(".")] for v in (old, new))
    return before[0] == after[0] and after > before


def check_requirements(old, new):
    before, after = old.splitlines(), new.splitlines()
    if len(before) != len(after):
        raise ValueError("A lista de bibliotecas mudou")
    for a, b in zip(before, after, strict=True):
        if a == b:
            continue
        x, y = PIN.fullmatch(a), PIN.fullmatch(b)
        if not x or not y or x[1] != y[1] or bool(x[3]) != bool(y[3]) or not small_step(x[2], y[2]):
            raise ValueError(f"Mudança fora do padrão: {b[:80]}")


def check_package(old, new):
    before, after = json.loads(old), json.loads(new)
    for section in SECTIONS:
        a, b = before.pop(section, {}), after.pop(section, {})
        if a.keys() != b.keys():
            raise ValueError("A lista de bibliotecas do site mudou")
        for name in a:
            if a[name] != b[name] and not small_step(a[name], b[name]):
                raise ValueError(f"Mudança fora do padrão: {name} {b[name]}")
    if before != after:
        raise ValueError("A configuração do site mudou")


def check_lock(package, old, new):
    declared, before, after = json.loads(package), json.loads(old)["packages"], json.loads(new)["packages"]
    if any(declared.get(s, {}) != after[""].get(s, {}) for s in SECTIONS):
        raise ValueError("package.json e package-lock.json divergem")
    for path, item in after.items():
        if not path or item == before.get(path):
            continue
        if (not item.get("resolved", "").startswith("https://registry.npmjs.org/")
                or not item.get("integrity", "").startswith("sha512-")):
            raise ValueError(f"Origem não reconhecida: {path}")
        if item.get("hasInstallScript") and not before.get(path, {}).get("hasInstallScript"):
            raise ValueError(f"Novo script de instalação: {path}")


def check(paths, read):
    """read(revisão, caminho) devolve o texto na main ("HEAD") ou no que foi preparado ("")."""
    if not paths:
        raise ValueError("Nada para integrar")
    for path in paths:
        if REQUIREMENTS.fullmatch(path):
            check_requirements(read("HEAD", path), read("", path))
        elif path == PACKAGE:
            check_package(read("HEAD", path), read("", path))
        elif path == LOCK:
            check_lock(read("", PACKAGE), read("HEAD", path), read("", path))
        else:
            raise ValueError(f"Arquivo não autorizado: {path}")


def git(*args):
    return subprocess.run(["git", *args], check=True, capture_output=True, text=True).stdout  # noqa: S603, S607


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("select", "check"))
    if parser.parse_args().command == "check":
        paths = [p for p in git("diff", "--cached", "--no-renames", "--name-only", "-z").split("\0") if p]
        check(paths, lambda revision, path: git("show", f"{revision}:{path}"))
        print("Conferido: " + ", ".join(paths))
        return
    chosen, notes = select(get)
    summary = "\n".join(f"- {n}" for n in notes) or "Nenhuma proposta do Dependabot aberta."
    print(summary)
    for name, text in (("GITHUB_STEP_SUMMARY", summary),
                       ("GITHUB_OUTPUT", "\n".join(f"{k}={v}" for k, v in (chosen or {}).items()))):
        if name in os.environ:
            with Path(os.environ[name]).open("a", encoding="utf-8") as output:
                output.write(text + "\n")


if __name__ == "__main__":
    try:
        main()
    except ValueError as error:
        sys.exit(f"Atualização recusada: {error}")
