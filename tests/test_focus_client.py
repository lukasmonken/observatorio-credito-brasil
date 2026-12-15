"""Contratos do Olinda sem acesso à rede."""

from datetime import date
import json
from unittest.mock import MagicMock
from urllib.parse import parse_qs, urlsplit

import pytest
import requests

from observatorio import focus_client as client


TODAY = date(2010, 1, 4)
OBS = {"Data": TODAY.isoformat(), "baseCalculo": 0}
SELIC = {**OBS, "Indicador": "Selic", "Reuniao": "R1/2011", "Mediana": 10}
IPCA = {**OBS, "Indicador": "IPCA", "DataReferencia": "02/2010", "Mediana": -0.2}
URL = "https://www.bcb.gov.br/api/servico/sitebcb/historicotaxasjuros"


def response(data, status=200):
    result = MagicMock()
    result.__enter__.return_value = result
    result.status_code = status
    if status >= 400:
        result.raise_for_status.side_effect = requests.HTTPError(response=result)
    result.iter_content.return_value = [json.dumps(data).encode()]
    return result


def test_yearly_filters_and_same_day_forecasts():
    session = MagicMock()
    session.get.side_effect = [
        response({"value": [SELIC, {**SELIC, "Reuniao": "R2/2011", "Mediana": 0}]}),
        response({"value": []}),
        response({"value": [IPCA]}),
        response({"value": []}),
    ]
    # No início do ano, a próxima pesquisa pode ainda não ter sido publicada.
    selic, ipca = client.fetch_expectations(session, date(2011, 1, 1))
    assert selic == {TODAY: {"R1/2011": 10.0, "R2/2011": 0.0}}
    assert ipca == {TODAY: {"2010-02-01": -0.2}}
    assert session.get.call_count == 4
    for index, call in enumerate(session.get.call_args_list):
        url = call.args[0]
        assert url.startswith(client.OLINDA)
        assert "+" not in url and "%20" in url
        params = parse_qs(urlsplit(url).query)
        selector = params["$filter"][0]
        assert "baseCalculo eq 0" in selector
        if index < 2:
            assert "ExpectativasMercadoSelic?" in url
            assert "Indicador eq 'Selic'" in selector
        else:
            assert "ExpectativaMercadoMensais?" in url
            assert "Indicador eq 'IPCA'" in selector
        if index % 2:
            assert "Data ge '2011-01-01' and Data le '2011-01-01'" in selector
        else:
            assert "Data ge '2010-01-01' and Data le '2010-12-31'" in selector
        assert params["$top"] == ["10000"] and params["$orderby"] == ["Data desc"]
        assert call.kwargs["allow_redirects"] is False
        assert call.kwargs["timeout"] == (10, 45)
        assert call.kwargs["headers"]["Accept"] == "application/json"


@pytest.mark.parametrize(
    "wrong",
    [
        {"Data": "09/10/2010"},
        {"Data": "2010-01-05"},
        {"Data": "2009-12-31"},
        {"baseCalculo": 1},
        {"baseCalculo": False},
        {"Indicador": "Câmbio"},
        {"Mediana": None},
        {"Mediana": "12"},
        {"Mediana": True},
        {"Mediana": float("inf")},
        {"Mediana": -100},
        {"Mediana": float("nan")},
        {"Reuniao": "R9/2010"},
        {"Reuniao": None},
        {"Reuniao": "R01/2010"},
    ],
)
def test_reject_invalid_or_mismatched_fields(wrong):
    session = MagicMock()
    session.get.return_value = response({"value": [{**SELIC, **wrong}]})
    with pytest.raises(ValueError):
        client.fetch_expectations(session, TODAY)
    session.get.assert_called_once()


def test_reject_invalid_ipca_reference():
    session = MagicMock()
    session.get.side_effect = [
        response({"value": [SELIC]}),
        response({"value": [{**IPCA, "DataReferencia": "13/2010"}]}),
    ]
    with pytest.raises(ValueError, match="Mês"):
        client.fetch_expectations(session, TODAY)


@pytest.mark.parametrize(
    "payload",
    [
        {"value": [SELIC, SELIC]},
        {"value": [SELIC], "@odata.nextLink": "https://olinda.bcb.gov.br/mais"},
        {"value": [SELIC], "@odata.count": 2},
        {"value": []},
        {"value": {}},
        {},
        [],
    ],
)
def test_reject_duplicate_truncated_and_empty_responses(payload):
    session = MagicMock()
    session.get.return_value = response(payload)
    with pytest.raises(ValueError):
        client.fetch_expectations(session, TODAY)


def test_reject_top_limit(monkeypatch):
    monkeypatch.setattr(client, "MAX_ROWS", 1)
    session = MagicMock()
    session.get.return_value = response({"value": [SELIC]})
    with pytest.raises(ValueError, match="truncada"):
        client.fetch_expectations(session, TODAY)


@pytest.mark.parametrize(
    "url",
    [
        "http://olinda.bcb.gov.br/dados",
        "https://www.bcb.gov.br.example.org/api",
        "https://www.bcb.gov.br@other.example.org/",
    ],
)
def test_reject_foreign_urls_before_sending(url):
    session = MagicMock()
    with pytest.raises(ValueError, match="URL"):
        client.fetch_json(session, url)
    session.get.assert_not_called()


def test_stream_limit_and_redirect(monkeypatch):
    monkeypatch.setattr(client, "MAX_BYTES", 5)
    large = response({})
    large.iter_content.return_value = [b"123", b"456"]
    session = MagicMock()
    session.get.side_effect = [large, response({}, 302)]
    with pytest.raises(ValueError, match="limite"):
        client.fetch_json(session, URL)
    with pytest.raises(ValueError, match="Resposta"):
        client.fetch_json(session, URL)


def test_retry_transient_failures_only(monkeypatch):
    pause = MagicMock()
    monkeypatch.setattr(client.time, "sleep", pause)
    session = MagicMock()
    session.get.side_effect = [
        response({}, 503),
        requests.Timeout(),
        response({"conteudo": []}),
        response({}, 400),
    ]
    assert client.fetch_json(session, URL) == {"conteudo": []}
    with pytest.raises(requests.HTTPError):
        client.fetch_json(session, URL)
    assert session.get.call_count == 4 and pause.call_count == 2


@pytest.mark.parametrize("body", [b"", b"<html>indisponivel</html>", b'{"value":', b"\xff"])
def test_retry_non_json_http_200(monkeypatch, body):
    monkeypatch.setattr(client.time, "sleep", lambda _: None)
    invalid = response({})
    invalid.iter_content.return_value = [body]
    session = MagicMock()
    session.get.side_effect = [invalid, response({"value": [SELIC]})]
    assert client.fetch_json(session, URL) == {"value": [SELIC]}
    assert session.get.call_count == 2


def test_persistent_html_aborts_without_printing_body(monkeypatch, caplog):
    monkeypatch.setattr(client.time, "sleep", lambda _: None)
    session = MagicMock()
    session.get.return_value = response({})
    session.get.return_value.iter_content.return_value = [b"<html>message</html>"]
    with pytest.raises(client.ServiceUnavailable, match="HTTP 200 sem JSON.*HTML") as exc:
        client.fetch_json(session, URL)
    assert session.get.call_count == 3
    assert "message" not in str(exc.value) + caplog.text


def test_retry_limit(monkeypatch):
    monkeypatch.setattr(client.time, "sleep", lambda _: None)
    session = MagicMock()
    session.get.side_effect = requests.ConnectionError()
    with pytest.raises(client.ServiceUnavailable, match="ConnectionError"):
        client.fetch_json(session, URL)
    assert session.get.call_count == 3


def test_retry_collection_only_when_service_is_unavailable(monkeypatch):
    from scripts import update_focus

    monkeypatch.setattr(client.time, "sleep", lambda _: None)
    session = MagicMock()
    session.get.return_value = response({}, 503)
    monkeypatch.setattr(update_focus, "collect", lambda _: client.fetch_json(session, URL))
    publish = MagicMock()
    monkeypatch.setattr(update_focus, "publish", publish)
    assert update_focus.main() == 75
    assert session.get.call_count == 3
    session.get.return_value = response([])
    with pytest.raises(ValueError, match="Formato JSON"):
        update_focus.main()
    publish.assert_not_called()
