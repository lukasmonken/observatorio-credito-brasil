"""Política de recuperação da coleta completa do SGS, sem chamadas de rede."""

from datetime import timedelta

from .monitoring import timestamp

RETRY_HOURS = (1, 3, 6)


def transient_failure(report):
    """Só a indisponibilidade da fonte permite uma nova coleta automática."""
    results = report.get("results", [])
    failed = [item for item in results if item.get("status") == "failed"]
    return (
        bool(failed)
        and report.get("status") in ("failed", "partial")
        and report.get("source_replay") is None
        and "snapshot_error" not in report
        and len(results)
        == report.get("requested_series")
        == report.get("catalog_series")
        and len({item["code"] for item in results}) == len(results)
        and len(failed) == report.get("failures")
        and len(results) - len(failed) == report.get("successes")
        and all(item.get("status") in ("success", "failed") for item in results)
        and all(item.get("retryable") is True for item in failed)
    )


def due_recovery(state, now):
    """Identifica a falha pelo par execução/tentativa. Diagnósticos antigos não habilitam retries."""
    if not state or not (
        state.get("status") == "failed"
        and state.get("stage") == "coleta_e_validacao"
        and state.get("retryable") is True
        and state.get("failed_series")
        and state.get("ended_at")
    ):
        return None
    count = state.get("retry_count")
    run_id = state.get("workflow_run_id")
    attempt = state.get("workflow_run_attempt")
    if not (
        type(count) is int
        and 0 <= count < len(RETRY_HOURS)
        and isinstance(run_id, str)
        and run_id.isascii()
        and run_id.isdecimal()
        and type(attempt) is int
        and attempt > 0
    ):
        return None
    age = now - timestamp(state["ended_at"])
    if timedelta(hours=RETRY_HOURS[count]) <= age < timedelta(days=1):
        return f"{run_id}:{attempt}"
    return None


def recovery_for_runs(state, now, runs):
    """Não repetir um diagnóstico superado por outra execução ou publicação."""
    parent = due_recovery(state, now)
    if not parent or not runs or any(r["status"] != "completed" for r in runs):
        return None
    latest = runs[0]
    if (
        latest.get("head_branch") == "main"
        and latest.get("conclusion") == "failure"
        and parent == f"{latest['id']}:{latest['run_attempt']}"
    ):
        return parent
    return None
