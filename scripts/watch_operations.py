"""Vigia da operação: repete o que falhou e mantém um único aviso aberto no GitHub.

`plan` só lê (API do Actions e arquivos de dados) e descreve o que fazer. `apply` recebe
esse plano, dispara as repetições e abre, atualiza ou fecha a issue. Sem dependências externas.
"""

import argparse
import calendar
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.monitoring import read_status, timestamp

LABEL = "operacao-automatica"
AUTHOR = "github-actions[bot]"
TITLE = "Aviso automático: parte da operação precisa de atenção"
BCB = "update-data.yml"
PAGES = "pages.yml"
# Coletas que só chegam ao site por workflow_run, sem push que acione o Pages.
PAGES_SOURCES = (BCB, "update-inflation.yml", "update-regional.yml")

RETRY_AFTER = timedelta(hours=1)
BCB_RETRY_AFTER = timedelta(hours=6)
MAX_DISPATCHES = 3
DISPATCH_WINDOW = timedelta(hours=24)
FAILURES = {"failure", "timed_out", "startup_failure"}
BRASILIA = timezone(timedelta(hours=-3))
READ_ERRORS = (URLError, OSError, ValueError, KeyError, TypeError, IndexError, AttributeError)


@dataclass(frozen=True)
class Workflow:
    name: str
    hours: int  # tempo máximo sem nenhum sucesso
    visitor: str
    retry: bool = True


OLD_DATA = "O site continua no ar com os últimos dados válidos desta fonte."
NOTHING = "Nada muda no site."
WORKFLOWS = {
    BCB: Workflow("Coleta diária do Banco Central", 72,
                  "O site continua no ar com a última base válida e mostra um aviso de atraso."),
    "update-inflation.yml": Workflow("Coleta da inflação do IBGE", 72, OLD_DATA),
    "update-regional.yml": Workflow("Coleta da desocupação regional do IBGE", 72, OLD_DATA),
    PAGES: Workflow("Publicação do site", 72,
                    "O site continua no ar na última versão publicada, sem os dados novos."),
    "backup-data.yml": Workflow("Backup no Google Drive", 72, NOTHING + " Falta uma cópia recente dos dados."),
    "monitor-pages.yml": Workflow("Conferência do site publicado", 36,
                                  "O site pode estar fora do ar ou com erro. Abra o endereço para conferir.", False),
    "monitor-data.yml": Workflow("Conferência da coleta do Banco Central", 72, NOTHING, False),
    "monitor-backup.yml": Workflow("Conferência dos backups", 72, NOTHING, False),
    "reconcile-indicators.yml": Workflow("Conferência dos indicadores com o Banco Central", 72,
                                         "Algum número pode estar diferente do publicado pela fonte.", False),
    "update-focus.yml": Workflow("Coleta das expectativas do Focus", 120, OLD_DATA),
    "update-treasury.yml": Workflow("Coleta das contas do Tesouro", 120, OLD_DATA),
    "update-extensions.yml": Workflow("Coleta de crédito livre, imóveis e comércio exterior", 120, OLD_DATA),
    # Só terças e quintas: de quinta a terça são 120 horas, mais o atraso do GitHub e as repetições.
    "update-quotes.yml": Workflow("Coleta do câmbio e do Tesouro Direto às terças e quintas", 168, OLD_DATA),
    "update-dependencies.yml": Workflow("Integração das atualizações de dependências", 120, NOTHING, False),
    "update-archive.yml": Workflow("Arquivamento mensal das coletas antigas", 960, NOTHING),
    "update-ifdata.yml": Workflow("Coleta das instituições financeiras (IFData)", 240, OLD_DATA),
}
# O Banco Central tem regra própria: aqui só entra a falha ao publicar.
RETRYABLE = frozenset(name for name, item in WORKFLOWS.items() if item.retry and name != BCB)


# --- Execuções -----------------------------------------------------------------------------

def main_runs(runs):
    """Execuções da main, da mais nova para a mais antiga.

    Uma PR de fork pode vir de uma branch chamada main; por isso o evento também é conferido.
    """
    kept = [r for r in runs if r.get("head_branch") == "main"
            and r["event"] not in ("pull_request", "pull_request_target")
            and r.get("conclusion") not in ("skipped", "cancelled")]
    return sorted(kept, key=started, reverse=True)


def started(run):
    # Uma nova tentativa conserva created_at e muda run_started_at.
    return timestamp(run.get("run_started_at") or run["created_at"])


def last_completed(runs):
    return next((r for r in runs if r["status"] == "completed"), None)


def last_success(runs):
    return max((r for r in runs if r.get("conclusion") == "success"),
               key=lambda r: timestamp(r["updated_at"]), default=None)


def failed_for(runs, now):
    """Tempo desde a falha, se a última execução concluída falhou."""
    latest = last_completed(runs)
    if latest and latest["conclusion"] in FAILURES:
        return now - timestamp(latest["updated_at"])
    return None


def can_dispatch(info, now):
    recent = [r for r in info["dispatches"] if now - timestamp(r["created_at"]) < DISPATCH_WINDOW]
    return (info["state"] == "active" and len(recent) < MAX_DISPATCHES
            and all(r["status"] == "completed" for r in info["runs"]))


def plan_dispatches(infos, now, retry_of="", state=None):
    """No máximo um disparo por workflow. A recuperação com retry_of é feita por outro job."""
    chosen = {}
    for name in sorted(RETRYABLE & infos.keys()):
        age = failed_for(infos[name]["runs"], now)
        if age is not None and age > RETRY_AFTER and can_dispatch(infos[name], now):
            chosen[name] = "a última execução falhou"
    bcb = infos.get(BCB)
    if bcb and not retry_of:
        age = failed_for(bcb["runs"], now)
        published = (state or {}).get("workflow_run_id")
        if (age is not None and age > BCB_RETRY_AFTER and published
                and str(published) != str(last_completed(bcb["runs"])["id"])
                and can_dispatch(bcb, now)):
            chosen[BCB] = "a coleta falhou e o resultado não chegou à main"
    pages = infos.get(PAGES)
    if pages and PAGES not in chosen and can_dispatch(pages, now):
        newest = max((started(r) for r in pages["runs"]), default=None)
        for source in PAGES_SOURCES:
            run = last_success(infos.get(source, {}).get("successes", []))
            if run is None:
                continue
            ended = timestamp(run["updated_at"])
            if now - ended > RETRY_AFTER and (newest is None or newest < ended):
                chosen[PAGES] = "uma coleta terminou e o site não foi publicado depois dela"
                break
    return [{"workflow": name, "reason": reason} for name, reason in chosen.items()]


# --- Alertas -------------------------------------------------------------------------------

def moment(value):
    return value.astimezone(BRASILIA).strftime("%d/%m/%Y às %Hh%M")


def alert(key, name, stopped, since, visitor, action, path):
    return {"key": key, "name": name, "stopped": stopped, "since": since,
            "visitor": visitor, "action": action, "path": path}


def workflow_alerts(infos, now):
    alerts = []
    for name, info in infos.items():
        spec = WORKFLOWS[name]
        page = f"actions/workflows/{name}"
        if info["state"] != "active":
            missing = info["state"] == "missing"
            alerts.append(alert(
                f"desativado:{name}", spec.name,
                "A rotina não existe mais no GitHub Actions." if missing else
                "A rotina está desativada no GitHub Actions e não roda mais.",
                "Data não informada pelo GitHub.", spec.visitor,
                "Sim. Restaure o arquivo da rotina no repositório." if missing else
                "Sim. Abra o link e clique em Enable workflow.",
                "actions" if missing else page))
            continue
        success = last_success(info["successes"])
        since = timestamp(success["updated_at"] if success else info["created_at"])
        if now - since <= timedelta(hours=spec.hours):
            continue
        latest = last_completed(info["runs"])
        failing = failed_for(info["runs"], now) is not None
        if not failing:
            action = "Sim. A rotina deixou de rodar no horário. Abra o link e clique em Run workflow."
        elif name == "backup-data.yml":
            action = ("Provavelmente. As repetições automáticas não bastaram. A autorização do Google Drive "
                      "pode ter vencido ou o espaço acabado. O passo a passo está em docs/backup.md.")
        elif name == BCB:
            action = ("Talvez. Falhas temporárias do Banco Central são repetidas sozinhas. "
                      "Abra o link para ver o motivo da última falha.")
        elif spec.retry:
            action = ("Talvez. O sistema continua repetindo, até três vezes por dia, mas ainda não resolveu. "
                      "Abra o link para ver o motivo da última falha.")
        elif name in ("monitor-data.yml", "monitor-backup.yml"):
            action = ("Talvez. Esta conferência volta ao normal quando o problema que ela aponta for resolvido. "
                      "Abra o link para ver qual é.")
        else:
            action = "Sim. Abra o link para ver o que a conferência encontrou."
        alerts.append(alert(
            f"sem-sucesso:{name}", spec.name, f"Nenhuma execução com sucesso há mais de {spec.hours} horas.",
            f"Último sucesso em {moment(since)}, horário de Brasília." if success else
            f"Nunca teve sucesso desde a criação, em {moment(since)}, horário de Brasília.",
            spec.visitor, action,
            f"actions/runs/{int(latest['id'])}" if latest and failing else page))
    return alerts


def month_end(value):
    day = date.fromisoformat(value)
    return day.replace(day=calendar.monthrange(day.year, day.month)[1])


def quarter_end(code):
    # IBGE: AAAATT, com TT de 01 a 04.
    if not re.fullmatch(r"\d{4}0[1-4]", code):
        raise ValueError("Trimestre inválido")
    return month_end(f"{code[:4]}-{int(code[4:]) * 3:02d}-01")


def column_max(data, name="date"):
    index = data["columns"].index(name)
    return month_end(max(row[index] for row in data["rows"]))


def housing_end(data):
    # A parte mais atrasada decide: preços, custos e financiamento vêm de fontes distintas.
    return month_end(min(
        max(row[0] for row in data["prices"]["sale"]["Índice FipeZAP"]),
        max(row[0] for row in data["costs"]["Brasil"]),
        max(row[0] for row in data["loans"]),
    ))


# arquivo, nome, limite em dias após o fim do período, leitura da última referência, workflow
SOURCES = (
    ("data/focus/expectations.json", "Expectativas do Focus", 15,
     lambda d: date.fromisoformat(max(r["survey_date"] for r in d["rows"])), "update-focus.yml"),
    ("data/inflation/7060.json", "IPCA detalhado", 60, column_max, "update-inflation.yml"),
    ("data/inflation/7062.json", "IPCA-15 detalhado", 60, column_max, "update-inflation.yml"),
    ("data/inflation/7063.json", "INPC detalhado", 60, column_max, "update-inflation.yml"),
    ("data/extensions/comex.json", "Comércio exterior", 60,
     lambda d: month_end(max(d["months"])), "update-extensions.yml"),
    # A taxa mensal dos imóveis é a parte mais atrasada. O Banco Central divulga cerca de 14 dias úteis depois do mês:
    # a de dezembro pode chegar em 21/01, 52 dias após o fim de novembro. A parte semanal é vigiada pelo histórico.
    ("data/extensions/bank_rates.json", "Juros por banco", 60,
     lambda d: min(date.fromisoformat(d["week"][1]), month_end(d["month"])), "update-extensions.yml"),
    ("data/extensions/bank_rates_history.json", "Histórico de juros por banco", 45,
     lambda d: date.fromisoformat(d["until"]), "update-extensions.yml"),
    # A fonte não informa a data. Vale a da última consulta, renovada toda semana.
    ("data/extensions/bank_fees.json", "Tarifas dos bancos", 21,
     lambda d: date.fromisoformat(d["collected_at"][:10]), "update-extensions.yml"),
    ("data/extensions/credit_detail.json", "Crédito livre", 75,
     lambda d: month_end(max(d["dates"])), "update-extensions.yml"),
    ("data/extensions/credit_states.json", "Crédito por estado", 75,
     lambda d: month_end(max(d["dates"])), "update-extensions.yml"),
    ("data/extensions/jobs.json", "Empregos formais", 90,
     lambda d: month_end(max(d["dates"])), "update-extensions.yml"),
    ("data/extensions/informality.json", "Informalidade", 90,
     lambda d: month_end(max(d["dates"])), "update-extensions.yml"),
    ("data/extensions/savings.json", "CDI e poupança", 60,
     lambda d: month_end(max(d["dates"])), "update-extensions.yml"),
    ("data/extensions/minimum_wage.json", "Salário mínimo", 60,
     lambda d: month_end(max(d["dates"])), "update-extensions.yml"),
    ("data/extensions/state_income.json", "Renda por estado", 180,
     lambda d: quarter_end(max(d["dates"]).replace("-", "0")), "update-extensions.yml"),
    # O resultado de um ano sai em novembro do segundo ano seguinte. Na véspera do próximo, o último já tem quase
    # três anos: o de 2024 vale até novembro de 2027, cerca de 1.064 dias.
    ("data/extensions/state_gdp.json", "PIB dos estados", 1100,
     lambda d: date(max(d["years"]), 12, 31), "update-extensions.yml"),
    # Dias úteis. O prazo cobre feriados prolongados.
    ("data/extensions/exchange_rates.json", "Cotações de moedas", 10,
     lambda d: date.fromisoformat(max(d["dates"])), "update-extensions.yml"),
    # O IBGE divulga o mês cerca de 45 dias depois.
    ("data/extensions/state_retail.json", "Comércio por estado", 90,
     lambda d: month_end(d["dates"][-1]), "update-extensions.yml"),
    ("data/extensions/pix.json", "Pix", 65, lambda d: month_end(d["dates"][-1]), "update-extensions.yml"),
    ("data/extensions/treasury_direct.json", "Tesouro Direto", 12,
     lambda d: date.fromisoformat(d["date"]), "update-extensions.yml"),
    ("data/extensions/ibge_calendar.json", "Agenda do IBGE", 10,
     lambda d: date.fromisoformat(max(e[0] for e in d["events"])), "update-extensions.yml"),
    ("data/extensions/sector_credit.json", "Crédito por atividade", 75,
     lambda d: month_end(max(d["dates"])), "update-extensions.yml"),
    # Dados anuais: o ano anterior sai ao longo do primeiro semestre.
    ("data/extensions/world.json", "Dados internacionais", 600,
     lambda d: date(max(d["years"]), 12, 31), "update-extensions.yml"),
    ("data/extensions/housing.json", "Imóveis", 75, housing_end, "update-extensions.yml"),
    ("data/treasury/central.json", "Contas do Tesouro", 90,
     lambda d: month_end(max(r["date"] for r in d["rows"])), "update-treasury.yml"),
    ("data/extensions/public_accounts.json", "Contas do Tesouro em detalhe", 90,
     lambda d: month_end(d["dates"][-1]), "update-treasury.yml"),
    ("data/regional/desocupacao.json", "Desocupação regional", 180,
     lambda d: quarter_end(max(q for r in d for q in r["rates"])), "update-regional.yml"),
    ("data/ifdata/ifdata.json", "Instituições financeiras (IFData)", 215, column_max, "update-ifdata.yml"),
)


def data_ages(root, today):
    """Última referência e idade em dias de cada arquivo. None quando não dá para ler."""
    result = []
    for path, name, limit, reader, workflow in SOURCES:
        try:
            last = reader(json.loads((root / path).read_text(encoding="utf-8")))
            age = (today - last).days
        except READ_ERRORS:
            last = age = None
        result.append({"path": path, "name": name, "limit": limit, "workflow": workflow,
                       "last": last, "age": age})
    return result


def data_alerts(ages):
    alerts = []
    for item in ages:
        page = f"actions/workflows/{item['workflow']}"
        if item["last"] is None:
            alerts.append(alert(
                f"ilegivel:{item['path']}", item["name"],
                f"O arquivo {item['path']} não existe ou não pôde ser lido.",
                "Percebido na última verificação.",
                "O site continua na última versão publicada, mas a próxima publicação pode falhar.",
                "Sim. O arquivo precisa ser restaurado a partir do histórico do repositório ou do backup.", page))
        elif item["age"] > item["limit"]:
            alerts.append(alert(
                f"antigo:{item['path']}", item["name"],
                f"A fonte não traz dado novo há mais de {item['limit']} dias.",
                f"O dado mais recente vai até {item['last']:%d/%m/%Y}.", OLD_DATA,
                "Talvez. A fonte pode ter atrasado a divulgação ou mudado o formato. Se o site da fonte já "
                "mostra um período mais novo, a coleta precisa de correção.", page))
    return alerts


# --- API do GitHub -------------------------------------------------------------------------

class GitHub:
    def __init__(self, repo, token, pause=time.sleep):
        if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo):
            raise ValueError("Repositório inválido")
        self.base = f"https://api.github.com/repos/{repo}/"
        self.token = token
        self.pause = pause

    def request(self, method, path, payload=None):
        request = Request(  # noqa: S310 — domínio fixo e repositório validado
            self.base + path, method=method,
            data=None if payload is None else json.dumps(payload).encode(),
            headers={"Authorization": f"Bearer {self.token}", "Accept": "application/vnd.github+json",
                     "Content-Type": "application/json"},
        )
        # Só a leitura é repetida: repetir uma escrita poderia duplicar disparo ou comentário.
        attempts = 3 if method == "GET" else 1
        for attempt in range(1, attempts + 1):
            try:
                with urlopen(request, timeout=20) as response:  # noqa: S310
                    body = response.read()
                return json.loads(body) if body else None
            except (URLError, OSError, ValueError) as error:
                permanent = isinstance(error, HTTPError) and error.code < 500 and error.code != 429
                if permanent or attempt == attempts:
                    raise
                self.pause(2 * attempt)

    def get(self, path):
        return self.request("GET", path)


def workflow_info(api, name):
    path = f"actions/workflows/{name}"
    try:
        workflow = api.get(path)
    except HTTPError as error:
        if error.code == 404:
            return {"state": "missing", "created_at": None, "runs": [], "successes": [], "dispatches": []}
        raise
    timestamp(workflow["created_at"])
    recent = api.get(f"{path}/runs?branch=main&per_page=50")["workflow_runs"]
    # Consulta própria: uma sequência longa de falhas não esconde o último sucesso.
    successes = api.get(f"{path}/runs?branch=main&status=success&per_page=20")["workflow_runs"]
    return {
        "state": workflow["state"], "created_at": workflow["created_at"],
        "runs": main_runs(recent), "successes": main_runs([*successes, *recent]),
        # Disparos cancelados também contam para o teto.
        "dispatches": [r for r in recent if r["event"] == "workflow_dispatch"],
    }


def make_plan(api, root, now, retry_of=""):
    infos, errors = {}, []
    for name in WORKFLOWS:
        try:
            infos[name] = workflow_info(api, name)
        except READ_ERRORS as error:
            errors.append(f"Não foi possível consultar {name}: {type(error).__name__}.")
    try:
        state = read_status(root)
    except READ_ERRORS as error:
        state = None
        errors.append(f"Não foi possível ler o diagnóstico da coleta: {type(error).__name__}.")
    ages = data_ages(root, now.astimezone(BRASILIA).date())
    plan = {"dispatches": plan_dispatches(infos, now, retry_of, state),
            "alerts": workflow_alerts(infos, now) + data_alerts(ages), "errors": errors}
    return plan, infos, ages


# --- Issue única ---------------------------------------------------------------------------

def marker(alerts):
    """Identifica a lista, sem o link: ele muda a cada repetição e não justifica nova edição."""
    content = sorted([a[k] for k in ("key", "since", "action")] for a in alerts)
    return f"<!-- lista:{hashlib.sha256(json.dumps(content).encode()).hexdigest()[:16]} -->"


def item_marker(item):
    """Marca oculta de cada problema, para reconhecer os que ainda não foram comunicados."""
    return f"<!-- item:{hashlib.sha256(item['key'].encode()).hexdigest()[:16]} -->"


def issue_body(alerts, repo):
    lines = ["Este aviso é criado, atualizado e fechado automaticamente. Quando tudo voltar ao normal, "
             "ele se fecha sozinho."]
    for item in alerts:
        lines += ["", f"### {item['name']}", "", f"- **O que parou:** {item['stopped']}",
                  f"- **Desde quando:** {item['since']}", f"- **O que o visitante vê:** {item['visitor']}",
                  f"- **É preciso agir?** {item['action']}",
                  f"- **Detalhes:** https://github.com/{repo}/{item['path']}", item_marker(item)]
    return "\n".join([*lines, "", marker(alerts), ""])


def sync_issue(api, plan, repo, now):
    """Abre, edita, fecha ou mantém. O texto da issue só é comparado, nunca interpretado."""
    alerts = plan["alerts"]
    found = api.get(f"issues?state=open&labels={LABEL}&per_page=100")
    issues = sorted((i for i in found if i["user"]["login"] == AUTHOR and "pull_request" not in i),
                    key=lambda i: i["number"])
    if plan["errors"] and (issues or not alerts):
        return "Consulta incompleta: aviso mantido como estava."
    if not alerts:
        for issue in issues:
            path = f"issues/{int(issue['number'])}"
            api.request("POST", f"{path}/comments", {
                "body": f"Tudo voltou ao normal em {moment(now)}, horário de Brasília. Nenhuma ação é necessária."})
            api.request("PATCH", path, {"state": "closed", "state_reason": "completed"})
        return "Aviso fechado." if issues else "Nenhum aviso necessário."
    body = issue_body(alerts, repo)
    if issues:
        current, path = issues[0].get("body") or "", f"issues/{int(issues[0]['number'])}"
        if marker(alerts) in current:
            return "Aviso já aberto, sem mudança."
        # O GitHub não notifica edições. O comentário vem antes: se a edição falhar, ele se repete
        # na próxima conferência, o que é melhor do que um problema novo passar em silêncio.
        new = [item["name"] for item in alerts if item_marker(item) not in current]
        if new:
            api.request("POST", f"{path}/comments", {
                "body": f"Problema novo desde o último aviso: {'; '.join(new)}. Os detalhes estão no texto acima."})
        api.request("PATCH", path, {"body": body})
        return "Aviso atualizado."
    try:
        api.get(f"labels/{LABEL}")
    except HTTPError as error:
        if error.code != 404:
            raise
        api.request("POST", "labels", {"name": LABEL, "color": "b60205",
                                       "description": "Aviso aberto e fechado pelo vigia da operação"})
    api.request("POST", "issues", {"title": TITLE, "body": body, "labels": [LABEL],
                                   "assignees": [repo.split("/")[0]]})
    return "Aviso aberto."


def apply_plan(api, plan, repo, now):
    """Cada ação é independente: devolve o que foi feito e o que falhou."""
    done, failures = [], list(plan["errors"])
    for item in plan["dispatches"]:
        name = item["workflow"]
        try:
            if name not in RETRYABLE | {BCB}:
                raise ValueError("Workflow fora da lista")
            api.request("POST", f"actions/workflows/{name}/dispatches", {"ref": "main"})
            done.append(f"Repetição solicitada: {name}.")
        except READ_ERRORS as error:
            failures.append(f"Não foi possível repetir {name}: {type(error).__name__}.")
    try:
        done.append(sync_issue(api, plan, repo, now))
    except READ_ERRORS as error:
        failures.append(f"Não foi possível atualizar o aviso: {type(error).__name__}.")
    return done, failures


# --- Linha de comando ----------------------------------------------------------------------

def plan_report(plan, infos, ages, now):
    lines = ["## Vigia da operação", "", f"Verificado em {moment(now)}, horário de Brasília.", "",
             "| Rotina | Último sucesso | Limite | Última execução concluída |", "| --- | --- | --- | --- |"]
    for name, info in infos.items():
        success, latest = last_success(info["successes"]), last_completed(info["runs"])
        age = f"há {(now - timestamp(success['updated_at'])).total_seconds() / 3600:.1f} h" if success else "nenhum"
        lines.append(f"| {name} | {age} | {WORKFLOWS[name].hours} h | {latest['conclusion'] if latest else 'nenhuma'} |")
    lines += ["", "| Fonte | Dado mais recente | Idade | Limite |", "| --- | --- | --- | --- |"]
    lines += [f"| {a['path']} | {a['last'] or 'ilegível'} | {'' if a['age'] is None else a['age']} dias | {a['limit']} dias |"
              for a in ages]
    lines += ["", "**Repetições**", ""]
    lines += [f"- {d['workflow']}: {d['reason']}." for d in plan["dispatches"]] or ["Nenhuma."]
    lines += ["", "**Alertas**", ""]
    lines += [f"- {a['name']}: {a['stopped']} {a['since']}" for a in plan["alerts"]] or ["Nenhum."]
    if plan["errors"]:
        lines += ["", "**Consultas que falharam**", "", *(f"- {e}" for e in plan["errors"])]
    return "\n".join(lines) + "\n"


def publish(text):
    print(text)
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as output:
            output.write(text + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("plan", "apply"))
    args = parser.parse_args()
    now = datetime.now(timezone.utc)
    repo = os.environ["GITHUB_REPOSITORY"]
    api = GitHub(repo, os.environ["GITHUB_TOKEN"])
    if args.command == "plan":
        plan, infos, ages = make_plan(api, ROOT, now, os.getenv("RETRY_OF", ""))
        failures = plan["errors"]
        publish(plan_report(plan, infos, ages, now))
        if os.getenv("GITHUB_OUTPUT"):
            with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
                output.write(f"plan={json.dumps(plan)}\n")
    else:
        done, failures = apply_plan(api, json.loads(os.environ["PLAN"]), repo, now)
        publish("\n".join(f"- {line}" for line in [*done, *failures]))
    for failure in failures:
        print(f"::error::{failure}")
    sys.exit(int(bool(failures)))


if __name__ == "__main__":
    main()
