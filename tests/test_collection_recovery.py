"""A recuperação só reabre falhas temporárias e ainda vigentes do SGS."""

import io
import json
from datetime import datetime, timedelta, timezone

import pytest

from observatorio.monitoring import read_status, write_status
from observatorio.recovery import due_recovery, recovery_for_runs, transient_failure
from scripts import monitor_update as monitor

NOW = datetime(2026, 12, 14, 12, tzinfo=timezone.utc)


def report(ended=NOW):
    return {
        "ended_at": ended.isoformat(),
        "source_replay": None,
        "requested_series": 2,
        "catalog_series": 2,
        "status": "partial",
        "successes": 1,
        "failures": 1,
        "results": [
            {"code": 433, "status": "success"},
            {"code": 24363, "status": "failed", "retryable": True, "error": "privado"},
        ],
    }


def failure(count=0):
    return {
        "workflow_run_id": "123",
        "workflow_run_attempt": 2,
        "status": "failed",
        "stage": "coleta_e_validacao",
        "failed_series": [24363],
        "retryable": True,
        "retry_count": count,
        "ended_at": NOW.isoformat(),
        "last_success_at": (NOW - timedelta(days=2)).isoformat(),
    }


def remote_run(**changes):
    return {
        "id": 123,
        "run_attempt": 2,
        "head_branch": "main",
        "status": "completed",
        "conclusion": "failure",
        **changes,
    }


def test_only_full_live_collection_with_exclusively_transient_errors():
    r = report()
    assert transient_failure(r)
    for change in (
        {"catalog_series": 3},
        {"source_replay": "raw"},
        {"snapshot_error": "error"},
        {"failures": 0},
        {"status": "success"},
        {"requested_series": 1},
    ):
        assert not transient_failure({**r, **change})
    r.update(status="failed", successes=0, failures=2)
    r["results"][0].update(status="failed", error="HTTP 503")
    assert not transient_failure(r)  # texto da exceção não habilita recuperação
    r["results"][0]["retryable"] = True
    assert transient_failure(r)


@pytest.mark.parametrize("count,hours", [(0, 1), (1, 3), (2, 6)])
def test_backoff_uses_end_of_last_attempt(count, hours):
    state = failure(count)
    end = NOW + timedelta(hours=hours)
    assert due_recovery(state, end - timedelta(seconds=1)) is None
    assert due_recovery(state, end) == "123:2"
    assert due_recovery(state, NOW + timedelta(days=1)) is None


@pytest.mark.parametrize(
    "change",
    [
        {"status": "success"},
        {"status": "cancelled"},
        {"stage": "testes"},
        {"retryable": False},
        {"retry_count": 3},
        {"retry_count": -1},
        {"retry_count": True},
        {"failed_series": []},
        {"workflow_run_id": "1\nx=2"},
        {"workflow_run_attempt": 0},
        {"ended_at": None},
    ],
)
def test_no_recovery_for_ineligible_diagnostics(change):
    assert due_recovery({**failure(), **change}, NOW + timedelta(hours=8)) is None


@pytest.mark.parametrize(
    "runs",
    [
        [],
        [remote_run(id=124)],
        [remote_run(run_attempt=3)],
        [remote_run(head_branch="other")],
        [remote_run(conclusion="cancelled")],
        [remote_run(conclusion="success")],
        [remote_run(status="queued")],
        [remote_run(), remote_run(id=122, status="in_progress")],
    ],
)
def test_no_dispatch_if_superseded_or_another_collection_active(runs):
    assert recovery_for_runs(failure(), NOW + timedelta(hours=1), runs) is None


def test_stale_dispatch_cannot_overwrite_latest_state(tmp_path):
    write_status(tmp_path, failure())
    with pytest.raises(ValueError, match="falha atual"):
        monitor.start(tmp_path, NOW + timedelta(hours=2), "123:1")
    assert read_status(tmp_path) == failure()


def test_automatic_recovery_then_success_then_new_daily_run(tmp_path, monkeypatch):
    directory = tmp_path / "data/processed/valid"
    directory.mkdir(parents=True)
    (directory / "manifest.json").write_text(
        json.dumps(
            {
                "snapshot_id": "valid",
                "created_at": failure()["last_success_at"],
            }
        )
    )
    pointer = directory.parent / "latest.json"
    pointer.write_text(json.dumps({"path": "data/processed/valid"}))
    saved = pointer.read_bytes()
    monkeypatch.setenv("GITHUB_RUN_ID", "123")
    monkeypatch.setenv("GITHUB_RUN_ATTEMPT", "2")
    monitor.start(tmp_path, NOW - timedelta(minutes=5))
    folder = tmp_path / "work/collection-a/data/processed"
    folder.mkdir(parents=True)
    attempt = folder / "last_attempt.json"
    attempt.write_text(json.dumps(report()))
    state = monitor.finish(tmp_path, NOW, "failed", "coleta_e_validacao")
    assert (
        state["retryable"] and state["last_success_at"] == failure()["last_success_at"]
    )
    assert "privado" not in json.dumps(state)
    assert pointer.read_bytes() == saved
    later = NOW + timedelta(hours=1)
    parent = recovery_for_runs(state, later, [remote_run()])
    assert parent == "123:2"
    monkeypatch.setenv("GITHUB_RUN_ID", "124")
    monkeypatch.setenv("GITHUB_RUN_ATTEMPT", "1")
    monitor.start(tmp_path, later, parent)
    assert read_status(tmp_path)["retry_count"] == 1
    attempt.write_text(json.dumps({"results": [{"code": 433, "status": "success"}]}))
    ok = monitor.finish(tmp_path, later, "success", "snapshot_validado")
    assert not ok["failed_series"] and not ok["retryable"]
    assert ok["last_success_at"] == later.isoformat()
    assert due_recovery(ok, later + timedelta(hours=6)) is None
    monitor.start(tmp_path, later + timedelta(days=1))
    assert read_status(tmp_path)["retry_count"] == 0


def test_cli_prints_only_validated_parent(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(monitor, "ROOT", tmp_path)
    monkeypatch.setattr("sys.argv", ["monitor_update.py", "recovery"])
    ended = datetime.now(timezone.utc) - timedelta(hours=2)
    write_status(tmp_path, {**failure(), "ended_at": ended.isoformat()})
    for run, expected in [(remote_run(), "123:2\n"), (remote_run(id=124), "")]:
        monkeypatch.setattr(
            "sys.stdin", io.StringIO(json.dumps({"workflow_runs": [run]}))
        )
        monitor.main()
        assert capsys.readouterr().out == expected
