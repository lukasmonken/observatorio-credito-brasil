"""Vigia da operação com relógio e API simulados."""

from datetime import date, datetime, timedelta, timezone
from email.message import Message
import io
import json
from pathlib import Path
import re
from urllib.error import HTTPError, URLError

import pytest

from scripts import watch_operations as watch

NOW = datetime(2026, 12, 22, 12, tzinfo=timezone.utc)
REPO = "dono/repo"
ROOT = Path(__file__).resolve().parents[1]


def ago(hours):
    return (NOW - timedelta(hours=hours)).isoformat()


def run(hours, conclusion="success", event="schedule", run_id=1, **changes):
    """Execução que durou zero segundo e terminou há `hours` horas."""
    return {"id": run_id, "head_branch": "main", "event": event, "conclusion": conclusion,
            "status": "completed" if conclusion else "in_progress",
            "created_at": ago(hours), "run_started_at": ago(hours), "updated_at": ago(hours), **changes}


class Api:
    """GitHub simulado. Guarda as escritas e pode falhar em caminhos escolhidos."""

    def __init__(self, runs=None, issues=(), fail=(), states=None, created=24 * 90, label=False):
        self.runs = runs or {}
        self.issues, self.fail, self.states = list(issues), fail, states or {}
        self.created, self.label, self.writes = created, label, []

    def error(self, code):
        return HTTPError("https://api.github.com", code, "erro", Message(), io.BytesIO())

    def get(self, path):
        for part, code in dict(self.fail).items():
            if part in path:
                raise self.error(code)
        if path.startswith("issues?"):
            assert f"labels={watch.LABEL}" in path and "state=open" in path
            return self.issues
        if path.startswith("labels/"):
            if self.label:
                return {}
            raise self.error(404)
        name = path.split("/")[2]
        if "/runs?" not in path:
            return {"state": self.states.get(name, "active"), "created_at": ago(self.created)}
        assert "branch=main" in path
        runs = self.runs.get(name, [run(0.5)])
        if "status=success" in path:
            runs = [r for r in runs if r["conclusion"] == "success"]
        return {"workflow_runs": runs}

    def request(self, method, path, payload=None):
        self.writes.append((method, path, payload))
        for part, code in dict(self.fail).items():
            if part in path:
                raise self.error(code)


def infos(**runs):
    api = Api({name.replace("_", "-") + ".yml": value for name, value in runs.items()})
    return {name: watch.workflow_info(api, name) for name in watch.WORKFLOWS}


def dispatched(retry_of="", state=None, **runs):
    return [d["workflow"] for d in watch.plan_dispatches(infos(**runs), NOW, retry_of, state)]


# --- Repetições ----------------------------------------------------------------------------

@pytest.mark.parametrize("name", sorted(watch.RETRYABLE))
def test_failed_workflow_is_repeated_once(name):
    api = Api({name: [run(2, "failure"), run(30)]})
    plan = watch.make_plan(api, ROOT, NOW)[0]
    assert [d["workflow"] for d in plan["dispatches"]] == [name]


def test_retry_list_is_the_agreed_one():
    assert watch.RETRYABLE == {"update-focus.yml", "update-treasury.yml", "update-ifdata.yml",
                               "update-extensions.yml", "update-quotes.yml", "update-inflation.yml", "update-regional.yml",
                               "pages.yml", "backup-data.yml", "update-archive.yml"}


@pytest.mark.parametrize("hours,expected", [(0.9, []), (1, []), (1.1, ["update-treasury.yml"])])
def test_retry_waits_one_hour(hours, expected):
    assert dispatched(update_treasury=[run(hours, "failure")]) == expected


def test_failure_age_counts_from_the_end():
    long_run = run(1.5, "failure", updated_at=ago(0.5))
    assert dispatched(update_treasury=[long_run]) == []


@pytest.mark.parametrize("count,expected", [(2, ["update-focus.yml"]), (3, []), (4, [])])
def test_at_most_three_dispatches_a_day(count, expected):
    runs = [run(2 + i, "failure", "workflow_dispatch", i) for i in range(count)]
    assert dispatched(update_focus=runs) == expected


def test_dispatches_older_than_a_day_free_the_quota_and_cancelled_ones_count():
    old = [run(2, "failure"), *(run(h, "failure", "workflow_dispatch") for h in (24, 25, 26))]
    assert dispatched(update_focus=old) == ["update-focus.yml"]
    cancelled = [run(2, "failure"), *(run(h, "cancelled", "workflow_dispatch") for h in (3, 4, 5))]
    assert dispatched(update_focus=cancelled) == []


def test_running_or_queued_blocks_dispatch():
    for status in ("in_progress", "queued", "pending", "waiting"):
        assert dispatched(update_focus=[run(0.1, None, status=status), run(5, "failure")]) == []


def test_pull_requests_skipped_and_cancelled_are_ignored():
    fork = run(2, "failure", "pull_request")
    assert dispatched(update_focus=[fork, run(20)]) == []
    assert dispatched(update_focus=[run(1, "success", "pull_request"), run(20, "failure")]) == ["update-focus.yml"]
    assert dispatched(update_focus=[run(2, None, "pull_request"), run(20, "failure")]) == ["update-focus.yml"]
    assert dispatched(update_focus=[run(2, "cancelled"), run(3, "skipped"), run(20, "failure")]) == ["update-focus.yml"]
    assert dispatched(update_focus=[run(2, "failure", head_branch="outra"), run(20)]) == []


def test_no_runs_and_later_success_need_no_retry():
    assert dispatched(update_ifdata=[]) == []
    assert dispatched(update_ifdata=[run(2), run(3, "failure")]) == []


def test_rerun_of_an_older_execution_is_the_latest():
    rerun = run(30, "success", run_started_at=ago(2), updated_at=ago(2))
    assert dispatched(update_ifdata=[run(10, "failure"), rerun]) == []


def test_monitors_and_disabled_workflows_are_never_dispatched():
    assert dispatched(monitor_pages=[run(5, "failure")], reconcile_indicators=[run(5, "failure")]) == []
    api = Api({"update-focus.yml": [run(5, "failure")]}, states={"update-focus.yml": "disabled_manually"})
    assert watch.make_plan(api, ROOT, NOW)[0]["dispatches"] == []


@pytest.mark.parametrize("hours,published,expected", [
    (6, "outra", []), (6.1, "outra", [watch.BCB]), (6.1, "7", []), (6.1, None, []),
])
def test_bcb_publication_failure(hours, published, expected):
    state = {"workflow_run_id": published}
    assert dispatched(state=state, update_data=[run(hours, "failure", run_id=7)]) == expected


def test_bcb_recovery_has_precedence_and_shares_the_quota():
    failed = [run(7, "failure", run_id=7)]
    assert dispatched("7:1", {"workflow_run_id": "6"}, update_data=failed) == []
    many = [*failed, *(run(8 + i, "failure", "workflow_dispatch") for i in range(3))]
    assert dispatched(state={"workflow_run_id": "6"}, update_data=many) == []


@pytest.mark.parametrize("source", watch.PAGES_SOURCES)
@pytest.mark.parametrize("hours,pages,expected", [
    (1, 10, []), (1.1, 10, [watch.PAGES]), (3, 2.9, []), (3, 3.1, [watch.PAGES]),
])
def test_pages_runs_after_each_collection(source, hours, pages, expected):
    key = source.removesuffix(".yml").replace("-", "_")
    assert dispatched(**{key: [run(hours)], "pages": [run(pages)]}) == expected


def test_late_pages_respects_quota_running_and_single_dispatch():
    late = {"update_data": [run(3)]}
    assert dispatched(**late, pages=[run(0.1, None), run(9)]) == []
    assert dispatched(**late, pages=[run(4 + i, event="workflow_dispatch") for i in range(3)]) == []
    assert dispatched(**late, pages=[run(9, "failure")]) == [watch.PAGES]
    # Um run do Pages que falhou depois da coleta já é tratado como falha, não como atraso.
    assert dispatched(**late, pages=[run(0.5, "failure")]) == []


# --- Alertas por tempo sem sucesso ---------------------------------------------------------

def keys(items):
    return [a["key"] for a in items]


@pytest.mark.parametrize("name", watch.WORKFLOWS)
def test_each_workflow_limit(name):
    limit = watch.WORKFLOWS[name].hours
    for hours, expected in ((limit, []), (limit + 0.1, [f"sem-sucesso:{name}"])):
        for runs in ([run(hours)], [run(1, "failure"), run(hours)]):
            api = Api({name: runs})
            info = {n: watch.workflow_info(api, n) for n in watch.WORKFLOWS}
            assert keys(watch.workflow_alerts(info, NOW)) == expected


def test_limits_are_the_agreed_ones():
    hours = {name: item.hours for name, item in watch.WORKFLOWS.items()}
    assert hours.pop("monitor-pages.yml") == 36
    assert {hours.pop(n) for n in ("update-focus.yml", "update-treasury.yml", "update-extensions.yml",
                                     "update-dependencies.yml")} == {120}
    assert hours.pop("update-ifdata.yml") == 240
    assert hours.pop("update-quotes.yml") == 168
    assert hours.pop("update-archive.yml") == 960
    assert set(hours.values()) == {72} and len(hours) == 8


def test_daily_quotes_do_not_hide_a_broken_source():
    # Vinte fontes sem sucesso há seis dias, com câmbio e Tesouro Direto em dia.
    api = Api({"update-extensions.yml": [run(1, "failure"), run(49, "failure"), run(144)],
               "update-quotes.yml": [run(25), run(73)]})
    info = {name: watch.workflow_info(api, name) for name in ("update-extensions.yml", "update-quotes.yml")}
    assert keys(watch.workflow_alerts(info, NOW)) == ["sem-sucesso:update-extensions.yml"]
    # O intervalo normal de quinta a terça, com seis horas de atraso, não gera aviso.
    late = {"update-quotes.yml": watch.workflow_info(Api({"update-quotes.yml": [run(126)]}), "update-quotes.yml")}
    assert watch.workflow_alerts(late, NOW) == []


@pytest.mark.parametrize("created,expected", [(239, []), (241, ["sem-sucesso:update-ifdata.yml"])])
def test_without_success_counts_from_creation(created, expected):
    api = Api({"update-ifdata.yml": []}, created=created)
    info = {"update-ifdata.yml": watch.workflow_info(api, "update-ifdata.yml")}
    assert keys(watch.workflow_alerts(info, NOW)) == expected


def test_disabled_or_removed_workflow_alerts_even_with_recent_success():
    api = Api(states={"update-focus.yml": "disabled_inactivity"}, fail={"update-ifdata.yml": 404})
    plan = watch.make_plan(api, ROOT, NOW)[0]
    assert {"desativado:update-focus.yml", "desativado:update-ifdata.yml"} <= set(keys(plan["alerts"]))
    assert plan["errors"] == []


def test_every_scheduled_production_workflow_is_watched():
    scheduled = {p.name for p in (ROOT / ".github/workflows").glob("*.yml") if "schedule:" in p.read_text()}
    assert scheduled - {"recover-data.yml"} <= watch.WORKFLOWS.keys()
    assert all((ROOT / ".github/workflows" / name).exists() for name in watch.WORKFLOWS)


# --- Alertas por idade do dado -------------------------------------------------------------

def write_sources(root, month="2026-11-01", quarter="202603", survey="2026-12-18"):
    table = {"columns": ["date", "x"], "rows": [["2025-01-01", 1], [month, 1]]}
    contents = {
        "data/focus/expectations.json": {"rows": [{"survey_date": survey}]},
        **{f"data/inflation/{n}.json": table for n in (7060, 7062, 7063)},
        "data/extensions/bank_rates.json": {"week": ["2026-11-24", "2026-11-30"], "month": month},
        "data/extensions/bank_rates_history.json": {"until": "2026-11-30"},
        "data/extensions/comex.json": {"months": [month]},
        "data/extensions/credit_detail.json": {"dates": [month]},
        "data/extensions/credit_states.json": {"dates": [month]},
        "data/extensions/jobs.json": {"dates": [month]},
        "data/extensions/informality.json": {"dates": [month]},
        "data/extensions/savings.json": {"dates": [month]},
        "data/extensions/minimum_wage.json": {"dates": [month]},
        "data/extensions/state_income.json": {"dates": ["2025-4", quarter[:4] + "-" + quarter[5:]]},
        "data/extensions/state_gdp.json": {"years": [2023, 2024]},
        "data/extensions/state_retail.json": {"dates": ["2026-10-01", "2026-11-01"]},
        "data/extensions/bank_fees.json": {"collected_at": "2026-12-18T12:00:00+00:00"},
        "data/extensions/pix.json": {"dates": ["2026-10-01", "2026-11-01"]},
        "data/extensions/treasury_direct.json": {"date": "2026-12-18"},
        "data/extensions/exchange_rates.json": {"dates": ["2026-12-17", "2026-12-18"]},
        "data/extensions/ibge_calendar.json": {"events": [["2026-12-18", "ipca", month]]},
        "data/extensions/sector_credit.json": {"dates": [month]},
        "data/extensions/world.json": {"years": [2024, 2025]},
        "data/extensions/housing.json": {"prices": {"sale": {"Índice FipeZAP": [[month]]}},
                                         "costs": {"Brasil": [[month]]}, "loans": [[month]]},
        "data/treasury/central.json": {"rows": [{"date": month}]},
        "data/extensions/public_accounts.json": {"dates": ["2026-10-01", month]},
        "data/regional/desocupacao.json": [{"rates": {"202504": 1, quarter: 1}}],
        "data/ifdata/ifdata.json": {**table, "rows": [["2026-09-01", 1]]},
    }
    for path, content in contents.items():
        (root / path).parent.mkdir(parents=True, exist_ok=True)
        (root / path).write_text(json.dumps(content))


LIMITS = {
    "data/focus/expectations.json": 15, "data/inflation/7060.json": 60, "data/inflation/7062.json": 60,
    "data/inflation/7063.json": 60, "data/extensions/comex.json": 60,
    "data/extensions/bank_rates.json": 45, "data/extensions/bank_rates_history.json": 45,
    "data/extensions/credit_detail.json": 75, "data/extensions/credit_states.json": 75, "data/extensions/jobs.json": 90, "data/extensions/informality.json": 90, "data/extensions/savings.json": 60, "data/extensions/minimum_wage.json": 60, "data/extensions/state_income.json": 180, "data/extensions/state_gdp.json": 1100, "data/extensions/treasury_direct.json": 12, "data/extensions/pix.json": 65, "data/extensions/state_retail.json": 90, "data/extensions/public_accounts.json": 90, "data/extensions/bank_fees.json": 21, "data/extensions/exchange_rates.json": 10, "data/extensions/ibge_calendar.json": 10, "data/extensions/sector_credit.json": 75, "data/extensions/world.json": 600, "data/extensions/housing.json": 75,
    "data/treasury/central.json": 90, "data/regional/desocupacao.json": 180, "data/ifdata/ifdata.json": 215,
}


@pytest.mark.parametrize("path,limit", LIMITS.items())
def test_data_age_limits(tmp_path, path, limit):
    write_sources(tmp_path)
    end = {"focus": date(2026, 12, 18), "ifdata": date(2026, 9, 30),
           "regional": date(2026, 9, 30)}.get(path.split("/")[1], date(2026, 11, 30))
    if path.endswith(("ibge_calendar.json", "exchange_rates.json", "treasury_direct.json", "bank_fees.json")):  # A data mais distante da agenda e a última cotação.
        end = date(2026, 12, 18)
    if path.endswith("state_income.json"):  # Dados trimestrais.
        end = date(2026, 9, 30)
    if path.endswith("state_gdp.json"):  # Dados anuais, com dois anos de atraso.
        end = date(2024, 12, 31)
    if path.endswith("world.json"):  # Dados anuais.
        end = date(2025, 12, 31)
    for days, expected in ((limit, False), (limit + 1, True)):
        ages = watch.data_ages(tmp_path, end + timedelta(days=days))
        assert next(a["age"] for a in ages if a["path"] == path) == days
        assert (f"antigo:{path}" in keys(watch.data_alerts(ages))) is expected
    assert {a["path"]: a["limit"] for a in ages} == LIMITS


def test_missing_or_invalid_file_alerts(tmp_path):
    write_sources(tmp_path)
    (tmp_path / "data/extensions/comex.json").unlink()
    (tmp_path / "data/treasury/central.json").write_text("{")
    (tmp_path / "data/ifdata/ifdata.json").write_text('{"columns": ["date"], "rows": []}')
    (tmp_path / "data/regional/desocupacao.json").write_text('[{"rates": {"202609": 1}}]')
    assert keys(watch.data_alerts(watch.data_ages(tmp_path, NOW.date()))) == [
        "ilegivel:data/extensions/comex.json", "ilegivel:data/treasury/central.json",
        "ilegivel:data/regional/desocupacao.json", "ilegivel:data/ifdata/ifdata.json"]


def test_housing_uses_the_most_delayed_part():
    data = {"prices": {"sale": {"Índice FipeZAP": [["2026-11-01"]]}},
            "costs": {"Brasil": [["2026-11-01"]]}, "loans": [["2026-09-01"]]}
    assert watch.housing_end(data) == date(2026, 9, 30)


def test_repository_files_are_readable():
    assert all(a["last"] for a in watch.data_ages(ROOT, NOW.date()))


# --- Issue única ---------------------------------------------------------------------------

def plan(*names, dispatches=(), errors=()):
    api = Api({name: [run(500, run_id=5)] for name in names})
    info = {name: watch.workflow_info(api, name) for name in names}
    return {"dispatches": [{"workflow": d, "reason": "x"} for d in dispatches],
            "alerts": watch.workflow_alerts(info, NOW), "errors": list(errors)}


def issue(body="", number=3, author=watch.AUTHOR, **extra):
    return {"number": number, "body": body, "user": {"login": author}, **extra}


def test_opens_one_issue_with_label_and_owner():
    api = Api()
    assert watch.apply_plan(api, plan("update-focus.yml", "pages.yml"), REPO, NOW) == (["Aviso aberto."], [])
    (_, label, _), (method, path, payload) = api.writes
    assert (label, method, path) == ("labels", "POST", "issues")
    assert payload["assignees"] == ["dono"] and payload["labels"] == [watch.LABEL]
    for text in ("O que parou", "Desde quando", "O que o visitante vê", "É preciso agir?",
                 "https://github.com/dono/repo/actions/workflows/pages.yml"):
        assert text in payload["body"]
    existing = Api(label=True)
    watch.apply_plan(existing, plan("pages.yml"), REPO, NOW)
    assert [w[1] for w in existing.writes] == ["issues"]


def test_edits_only_when_the_list_changes():
    first = plan("update-focus.yml")
    body = watch.issue_body(first["alerts"], REPO)
    same = Api(issues=[issue(body)])
    watch.apply_plan(same, first, REPO, NOW + timedelta(hours=6))
    assert same.writes == []
    changed = Api(issues=[issue(body)])
    watch.apply_plan(changed, plan("update-focus.yml", "pages.yml"), REPO, NOW)
    # Edição não gera notificação: um problema novo precisa de comentário, e só ele é citado.
    assert [w[:2] for w in changed.writes] == [("POST", "issues/3/comments"), ("PATCH", "issues/3")]
    comment = changed.writes[0][2]["body"]
    assert watch.WORKFLOWS["pages.yml"].name in comment
    assert watch.WORKFLOWS["update-focus.yml"].name not in comment
    assert set(changed.writes[1][2]) == {"body"}
    both = plan("update-focus.yml", "pages.yml")
    solved = Api(issues=[issue(watch.issue_body(both["alerts"], REPO))])
    watch.apply_plan(solved, first, REPO, NOW)
    assert [w[:2] for w in solved.writes] == [("PATCH", "issues/3")]


def test_new_failed_run_alone_does_not_edit():
    def alerts(run_id):
        api = Api({"update-focus.yml": [run(2, "failure", run_id=run_id), run(200)]})
        return watch.workflow_alerts({"update-focus.yml": watch.workflow_info(api, "update-focus.yml")}, NOW)
    assert alerts(8)[0]["path"] == "actions/runs/8"
    assert watch.marker(alerts(8)) == watch.marker(alerts(9))


def test_comments_and_closes_when_everything_is_normal():
    api = Api(issues=[issue(number=3), issue(number=4)])
    assert watch.apply_plan(api, plan(), REPO, NOW) == (["Aviso fechado."], [])
    assert [w[:2] for w in api.writes] == [("POST", "issues/3/comments"), ("PATCH", "issues/3"),
                                           ("POST", "issues/4/comments"), ("PATCH", "issues/4")]
    assert api.writes[1][2]["state"] == "closed"
    assert Api().writes == [] and watch.apply_plan(Api(), plan(), REPO, NOW)[1] == []


def test_issues_from_other_authors_and_pull_requests_are_untouched():
    api = Api(issues=[issue(author="visitante"), issue(pull_request={})])
    watch.apply_plan(api, plan(), REPO, NOW)
    assert api.writes == []


def test_partial_dispatch_failure_does_not_stop_the_rest():
    api = Api(fail={"pages.yml/dispatches": 403})
    done, failures = watch.apply_plan(
        api, plan("update-focus.yml", dispatches=["pages.yml", "update-focus.yml"]), REPO, NOW)
    assert done == ["Repetição solicitada: update-focus.yml.", "Aviso aberto."]
    assert failures == ["Não foi possível repetir pages.yml: HTTPError."]
    assert ("POST", "actions/workflows/update-focus.yml/dispatches", {"ref": "main"}) in api.writes


def test_issue_failure_is_reported_after_dispatches():
    api = Api(fail={"issues?": 500})
    done, failures = watch.apply_plan(api, plan(dispatches=["pages.yml"]), REPO, NOW)
    assert done and failures == ["Não foi possível atualizar o aviso: HTTPError."]


def test_apply_refuses_workflow_outside_the_list():
    api = Api()
    failures = watch.apply_plan(api, plan(dispatches=["../../outro", "ci.yml"]), REPO, NOW)[1]
    assert len(failures) == 2 and api.writes == []


def test_failed_reading_is_an_error_and_never_closes_the_issue():
    api = Api(fail={"update-focus.yml": 500}, issues=[issue()])
    partial, info, _ = watch.make_plan(api, ROOT, NOW)
    assert partial["errors"] == ["Não foi possível consultar update-focus.yml: HTTPError."]
    assert len(info) == len(watch.WORKFLOWS) - 1
    partial["alerts"] = []
    failures = watch.apply_plan(api, partial, REPO, NOW)[1]
    assert failures == partial["errors"] and api.writes == []
    new = Api()
    watch.apply_plan(new, plan("pages.yml", errors=["x"]), REPO, NOW)
    assert ("POST", "issues") in [w[:2] for w in new.writes]


# --- Rede e linha de comando ---------------------------------------------------------------

def test_reads_are_repeated_and_writes_are_not(monkeypatch):
    calls = []

    def urlopen(request, timeout):
        calls.append(request.get_method())
        raise URLError("queda")

    monkeypatch.setattr(watch, "urlopen", urlopen)
    api = watch.GitHub(REPO, "token", pause=lambda seconds: None)
    for method in ("GET", "POST"):
        with pytest.raises(URLError):
            api.request(method, "x", {})
    assert calls == ["GET"] * 3 + ["POST"]
    with pytest.raises(ValueError):
        watch.GitHub("dono/repo/../outro", "token")


def test_command_line_passes_the_plan_in_one_line(tmp_path, monkeypatch):
    output, api = tmp_path / "output", Api({"update-focus.yml": [run(2, "failure"), run(3)]})
    monkeypatch.setattr(watch, "GitHub", lambda repo, token: api)
    monkeypatch.setattr(watch, "make_plan", lambda *a: ({**plan(dispatches=["update-focus.yml"])}, {}, []))
    monkeypatch.setenv("GITHUB_REPOSITORY", REPO)
    monkeypatch.setenv("GITHUB_TOKEN", "token")
    monkeypatch.setenv("GITHUB_OUTPUT", str(output))
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(tmp_path / "summary"))
    monkeypatch.setattr("sys.argv", ["watch_operations.py", "plan"])
    with pytest.raises(SystemExit) as code:
        watch.main()
    assert code.value.code == 0 and api.writes == []
    text = output.read_text()
    assert text.count("\n") == 1 and text.startswith("plan=")
    monkeypatch.setenv("PLAN", text.removeprefix("plan="))
    monkeypatch.setattr("sys.argv", ["watch_operations.py", "apply"])
    with pytest.raises(SystemExit) as code:
        watch.main()
    assert code.value.code == 0 and api.writes[0][1] == "actions/workflows/update-focus.yml/dispatches"


def test_workflow_limits_write_permissions_to_the_action_jobs():
    text = (ROOT / ".github/workflows/recover-data.yml").read_text(encoding="utf-8")
    header, jobs = text.split("\njobs:\n")
    check, dispatch, act = re.split(r"\n  (?:dispatch|act):\n", jobs)
    assert "write" not in header and ": write" not in check
    assert re.findall(r"(\w+): write", dispatch) == ["actions"]
    assert re.findall(r"(\w+): write", act) == ["actions", "issues"]
    for job in (dispatch, act):
        assert "github.event_name != 'push'" in job
    # Todo arquivo lido está no checkout parcial.
    for path, *_ in watch.SOURCES:
        assert f"/{path.rsplit('/', 1)[0]}/\n" in check
