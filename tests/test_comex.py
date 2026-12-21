from datetime import date
from pathlib import Path
from unittest.mock import Mock

import pytest
import requests

from observatorio.comex import TARGET, TOP, WINDOW, calendar, load_comex, validate
from scripts import update_comex as job


def test_snapshot_matches_source_totals():
    data = load_comex(Path(__file__).resolve().parents[1])
    assert len(data["months"]) == WINDOW
    assert len(data["countries"]) == TOP + 1
    assert "27" in data["products"] and "NA" in data["products"]
    assert data["totals"][-1] == [
        sum(row[i] for row in data["series"]) for i in (-2, -1)
    ]


def test_invalid_snapshot():
    data = load_comex(Path(__file__).resolve().parents[1])
    with pytest.raises(ValueError, match="Janela incompleta"):
        validate({**data, "months": data["months"][1:]})
    with pytest.raises(ValueError, match="duplicado"):
        validate({**data, "series": data["series"][1:] + [data["series"][-1]]})
    with pytest.raises(ValueError, match="Valor FOB"):
        data["series"][0][-1] = True
        validate(data)
    data["series"][0][-1] = data["totals"][-1][-1] + 1
    with pytest.raises(ValueError, match="totais oficiais"):
        validate(data)


def test_retry_and_timeout(monkeypatch):
    monkeypatch.setattr(job, "sleep", lambda _: None)
    s = Mock()
    ok = Mock()
    ok.json.return_value = {"success": True, "data": {"list": [1]}}
    s.post.side_effect = [requests.Timeout, ok]
    assert job.query(s, {"flow": "export"}) == {"list": [1]}
    assert s.post.call_count == 2
    s.get.side_effect = requests.Timeout
    with pytest.raises(requests.Timeout):
        job.query(s)
    assert s.get.call_count == 3


def fake_api(session, payload=None):
    if payload is None:
        return {"year": "2025", "monthNumber": "02", "updated": "2025-03-07"}
    start, stop = payload["period"]["from"], payload["period"]["to"]
    assert start[:4] == stop[:4]
    result = []
    for m in range(int(start[-2:]), int(stop[-2:]) + 1):
        period = {"year": start[:4], "monthNumber": str(m)}
        rate = 10_000 if payload["flow"] == "export" else 20_000
        if not payload["details"]:
            result.append({**period, "metricFOB": str(sum(range(1, 15)) * rate)})
        elif payload["details"] == ["chapter"]:
            result.append(
                {
                    **period,
                    "chapterCode": "02",
                    "chapter": "Carnes",
                    "metricFOB": str(sum(range(1, 15)) * rate - 14),
                }
            )
        else:
            for i in range(1, 15):
                record = {**period, "country": f"P{i}", "metricFOB": str(i * rate)}
                if "chapter" in payload["details"]:
                    record.update(
                        chapterCode="02", chapter="Carnes", metricFOB=str(i * rate - 1)
                    )
                result.append(record)
    return {"list": result}


def test_crossing_totals_and_no_unnecessary_writes(monkeypatch, tmp_path):
    api = Mock(side_effect=fake_api)
    monkeypatch.setattr(job, "query", api)
    assert job.update(tmp_path, None)
    dataset = load_comex(tmp_path)
    assert dataset["months"] == calendar(date(2025, 2, 1))
    assert dataset["months"][0] == "2023-03-01"
    assert dataset["countries"][0] == "P14"
    matrix = {(c, k): values for c, k, *values in dataset["series"]}
    assert matrix["P14", "02"] == [139_999, 279_999] * WINDOW
    assert matrix["Demais parceiros", "02"] == [29_998, 59_998] * WINDOW
    assert matrix["Demais parceiros", "NA"] == [2, 2] * WINDOW
    path = tmp_path / TARGET
    timestamp = path.stat().st_mtime_ns
    api.reset_mock()
    assert not job.update(tmp_path, None)
    api.assert_called_once_with(None)
    assert not job.update(tmp_path, None, refresh=True)
    assert path.stat().st_mtime_ns == timestamp


@pytest.mark.parametrize(
    "fault", ["regression", "incomplete", "rollover", "missing_chapter"]
)
def test_keeps_last_publication_on_error(monkeypatch, tmp_path, fault):
    monkeypatch.setattr(job, "query", fake_api)
    job.update(tmp_path, None)
    path = tmp_path / TARGET
    before = path.read_bytes()
    releases = 0

    def broken(session, payload=None):
        nonlocal releases
        response = fake_api(session, payload)
        if payload is None:
            releases += 1
            if fault == "regression":
                response["monthNumber"] = "01"
            if fault == "rollover" and releases == 2:
                response["updated"] = "2025-03-08"
        elif fault == "incomplete" and not payload["details"]:
            response["list"].pop()
        elif fault == "missing_chapter" and payload["details"] == [
            "country",
            "chapter",
        ]:
            # Apenas US$ 1 de diferença já deve impedir uma falsa conciliação.
            row = response["list"][-1]
            row["metricFOB"] = str(int(row["metricFOB"]) - 1)
        return response

    monkeypatch.setattr(job, "query", broken)
    with pytest.raises(ValueError):
        job.update(tmp_path, None, refresh=True)
    assert path.read_bytes() == before
