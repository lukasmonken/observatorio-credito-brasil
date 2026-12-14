import json
from datetime import date
from unittest.mock import Mock, call

import pytest
import requests

from observatorio import pipeline
from observatorio.client import APIError, SGSClient, TransientAPIError
from tests.test_core import response


@pytest.mark.parametrize(
    "failure",
    [
        response(429),
        response(502),
        response(503),
        requests.exceptions.Timeout(),
        requests.exceptions.ConnectionError(),
    ],
)
def test_exhausted_request_preserves_transient_type(tmp_path, failure):
    session, sleep = Mock(), Mock()
    session.get.side_effect = [failure] * 3
    client = SGSClient(tmp_path, "run", session=session, sleeper=sleep)
    with pytest.raises(TransientAPIError, match="3 tentativas"):
        client.fetch(433, date(2020, 1, 1), date(2020, 1, 31))
    assert session.get.call_count == 3
    assert sleep.call_args_list == [call(1), call(2)]


@pytest.mark.parametrize(
    "failure",
    [
        response(404),
        response(200, [{"data": "01/01/2020"}]),
        requests.exceptions.SSLError("certificate verify failed"),
    ],
)
def test_permanent_failure_stops_immediately(tmp_path, failure):
    session, sleep = Mock(), Mock()
    session.get.side_effect = [failure]
    client = SGSClient(tmp_path, "run", session=session, sleeper=sleep)
    with pytest.raises(APIError) as error:
        client.fetch(433, date(2020, 1, 1), date(2020, 1, 31))
    assert not isinstance(error.value, TransientAPIError)
    assert session.get.call_count == 1
    sleep.assert_not_called()


def test_pipeline_marks_only_transient_sgs_failures_in_reports(tmp_path, monkeypatch):
    replies = {
        433: response(200, [{"data": "01/01/2020", "valor": "1"}]),
        20539: response(200, [{"data": "01/01/2020", "valor": "-10"}]),
        24363: response(503),
        24364: response(200, [{"data": "01/01/2020"}]),
    }
    by_url = {
        f"https://api.bcb.gov.br/dados/serie/bcdata.sgs.{code}/dados": reply
        for code, reply in replies.items()
    }

    class OfflineClient(SGSClient):
        def __init__(self, *args, **kwargs):
            session = Mock()
            session.get.side_effect = lambda url, **kw: by_url[url]
            super().__init__(*args, session=session, sleeper=lambda _: None, **kwargs)

    monkeypatch.setattr(pipeline, "SGSClient", OfflineClient)
    result = pipeline.run_pipeline(
        start=date(2020, 1, 1),
        end=date(2020, 1, 31),
        full=True,
        codes=list(replies),
        url="sqlite:///:memory:",
        output_root=tmp_path,
    )
    assert result["status"] == "partial"
    results = {item["code"]: item for item in result["results"]}
    assert results[433]["status"] == "success"
    assert "retryable" not in results[433]
    assert results[24363]["retryable"] is True
    assert "Campos" in results[24364]["error"]
    assert "negativo" in results[20539]["error"]
    for code in (24364, 20539):
        assert not results[code].get("retryable")
    for path in (
        tmp_path / "data/processed/last_attempt.json",
        tmp_path / "reports/runs" / f"{result['run_id']}.json",
    ):
        assert json.loads(path.read_text())["results"] == result["results"]
