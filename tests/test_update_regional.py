"""Coleta da PNAD trimestral pela API de Agregados e pelo SIDRA."""

import json
from unittest.mock import Mock

import pytest
import requests

from scripts import update_regional as regional


PUBLISHED = regional.TARGET.read_bytes()


@pytest.fixture
def sidra():
    cells = [{"D2C": "Variável (Código)", "D3C": "Trimestre (Código)"}]
    keys = sorted((level, code) for level, codes in regional.IDS.items() for code in codes)
    for (level, code), row in zip(keys, json.loads(PUBLISHED), strict=True):
        for quarter, value in row["rates"].items():
            cells.append({"NC": level[1:], "MN": "%", "D1C": code, "D1N": row["name"],
                          "D2C": "4099", "D3C": quarter, "V": str(value)})
    return cells


def response(status, payload=None):
    result = requests.Response()
    result.status_code = status
    result._content = json.dumps(payload).encode()
    return result


@pytest.mark.parametrize("failure", [
    response(403), response(429), response(503), requests.ConnectionError(), requests.Timeout()
])
def test_alternative_maintains_territories_rates_and_order(failure, sidra, monkeypatch):
    session = requests.Session()
    get = Mock(side_effect=[failure, response(200, [sidra[0], *reversed(sidra[1:])])])
    monkeypatch.setattr(session, "get", get)
    assert regional.collect(session) == json.loads(PUBLISHED)
    assert [call.args[0] for call in get.call_args_list] == [regional.URL, regional.SIDRA]
    adapter = session.get_adapter(regional.SIDRA)
    assert isinstance(adapter, requests.adapters.HTTPAdapter)
    policy = adapter.max_retries
    assert policy.total == 2 and not policy.is_retry("GET", 403)
    assert all(policy.is_retry("GET", status) for status in [429, 500, 502, 503, 504])


def test_validation_failure_is_not_a_reason_to_switch_sources():
    session = Mock()
    session.get.return_value = response(200, [])
    with pytest.raises(ValueError):
        regional.collect(session)
    session.get.assert_called_once()


@pytest.mark.parametrize("change", [
    {"D2C": "4098"}, {"MN": "R$"}, {"V": "..."}, {"V": "101"}, {"D3C": "202605"},
    {"D1N": "Outra região"}, {"NC": "6"}
])
def test_inconsistent_cell_is_refused(sidra, change):
    sidra[-1].update(change)
    with pytest.raises(ValueError):
        regional.normalize_sidra(sidra)


def test_partial_and_duplicate_responses_are_refused(sidra):
    with pytest.raises(ValueError):
        regional.normalize_sidra(sidra[:-1])
    with pytest.raises(ValueError, match="duplicado"):
        regional.normalize_sidra(sidra + sidra[1:2])


def test_alternative_is_idempotent_and_preserves_previous_data(monkeypatch, tmp_path, sidra):
    target = tmp_path / "pnad.json"
    monkeypatch.setattr(regional, "TARGET", target)
    old = [sidra[0], *(dict(c, D3C=str(int(c["D3C"]) - 100)) for c in sidra[1:])]
    replies = [response(200, sidra), response(200, sidra), response(200, old), response(502)]
    monkeypatch.setattr(requests.Session, "get", Mock(side_effect=[
        r for reply in replies for r in (response(403), reply)
    ]))
    regional.main()
    assert target.read_bytes() == PUBLISHED
    stamp = target.stat().st_mtime_ns
    regional.main()
    with pytest.raises(ValueError, match="anterior"):
        regional.main()
    with pytest.raises(requests.HTTPError):
        regional.main()
    assert target.read_bytes() == PUBLISHED
    assert target.stat().st_mtime_ns == stamp
