"""Cobertura de habitação, validação das fontes e preservação da publicação."""

from copy import deepcopy
from datetime import datetime
from io import BytesIO
import json
from pathlib import Path

import openpyxl
import pytest
import requests

from observatorio import housing

ROOT = Path(__file__).resolve().parents[1]


def test_housing_coverage():
    data = housing.load_housing(ROOT)
    assert len(data["prices"]["sale"]) >= 57
    assert len(data["prices"]["rent"]) >= 37
    assert len(data["prices"]["business-rent"]) >= 11
    assert len(data["prices"]["business-sale"]) >= 11
    assert len(data["costs"]) == 28
    assert data["loans"][0][0] == "2022-01-01"
    assert all(row[1] > 0 for row in data["loans"])


def _workbook(title="Preço médio (R$/m²)", summary_price=4450):
    book = openpyxl.Workbook()
    summary = book.active
    summary.title = "Resumo"
    sheet = book.create_sheet(housing.INDEX)
    sheet.cell(1, 2, housing.INDEX)
    sheet.cell(4, 2, "Data")
    sheet.cell(5, 2, datetime(2026, 2, 1))
    for key, (idx, mom, yoy, price, check) in housing.SEGMENTS.items():
        sheet.cell(
            1,
            idx + 1,
            "Imóveis comerciais"
            if key.startswith("business")
            else "Imóveis residenciais",
        )
        sheet.cell(2, idx + 1, "Venda" if key.endswith("sale") else "Locação")
        for j, name in zip(
            (idx, mom, yoy, price),
            ("Número-Índice", "Var. mensal (%)", "Var. em 12 meses (%)", title),
        ):
            sheet.cell(3, j + 1, name)
            sheet.cell(4, j + 1, "Total")
        if key == "sale":
            sheet.cell(5, price + 1, 4450)
            sheet.cell(5, mom + 1, -0.012)
            sheet.cell(5, yoy + 1, ".")
            summary.cell(6, check + 1, datetime(2026, 2, 1))
            summary.cell(7, 1, housing.INDEX)
            summary.cell(7, check + 1, summary_price)
    sheet.cell(4, 56, "Total")
    out = BytesIO()
    book.save(out)
    return out.getvalue()


def test_fipe_units_missing_and_negative_values():
    data = housing.parse_fipe(_workbook())
    assert data["sale"][housing.INDEX] == [["2026-02-01", 4450, -1.2, None]]
    assert data["rent"] == {}
    with pytest.raises(ValueError, match="Colunas"):
        housing.parse_fipe(_workbook(title="Venda total"))
    with pytest.raises(ValueError, match="Resumo"):
        housing.parse_fipe(_workbook(summary_price=4000))


def test_sinapi_ids_not_column_order():
    raw = []
    for code, value in zip(housing.VARIABLES, [2000, 1200, 800, 0.12, 5.1]):
        series = {
            "localidade": {"nome": "Brasil", "nivel": {"id": "N1"}},
            "serie": {"202602": str(value)},
        }
        raw.append(
            {
                "id": code,
                "unidade": housing.VARIABLES[code],
                "resultados": [{"series": [series]}],
            }
        )
    assert housing.parse_sinapi(json.dumps(raw[::-1]).encode()) == {
        "Brasil": [["2026-02-01", 2000, 1200, 800, 0.12, 5.1]]
    }
    raw[0]["unidade"] = "%"
    with pytest.raises(ValueError, match="unidade"):
        housing.parse_sinapi(json.dumps(raw).encode())


def test_sgs_rejects_calendar_mismatch():
    raw = {key: b'[{"data":"01/01/2026","valor":"10.01"}]' for key in housing.CODES}
    assert housing.parse_loans(raw) == [["2026-01-01", 10.01, 10.01]]
    raw["20704"] = b'[{"data":"01/02/2026","valor":"25000"}]'
    with pytest.raises(ValueError, match="divergentes"):
        housing.parse_loans(raw)


@pytest.mark.parametrize(
    "invalid", ["missing", "component", "gap", "regression", "number", "source"]
)
def test_invalid_or_receding_data_never_overwrites(tmp_path, invalid):
    data = housing.load_housing(ROOT)
    target = tmp_path / housing.TARGET
    assert housing.publish(tmp_path, data)
    before = target.read_bytes()
    assert not housing.publish(tmp_path, data)
    changed = deepcopy(data)
    if invalid == "missing":
        del changed["prices"]["sale"]["São Paulo"]
    elif invalid == "component":
        changed["costs"]["Brasil"][0][1] += 25
    elif invalid == "gap":
        del changed["loans"][1]
    elif invalid == "regression":
        changed["loans"].pop()
    elif invalid == "number":
        changed["loans"][-1][1] = float("nan")
    else:
        changed["sources"]["fipe"]["url"] = "https://example.org"
    with pytest.raises(ValueError):
        housing.publish(tmp_path, changed)
    assert target.read_bytes() == before


def test_failure_during_write_keeps_last_valid_file(tmp_path, monkeypatch):
    data = housing.load_housing(ROOT)
    housing.publish(tmp_path, data)
    data["loans"][0][1] += 1

    def fail(*args, **kwargs):
        raise OSError("disco cheio")

    monkeypatch.setattr(json, "dump", fail)
    with pytest.raises(OSError):
        housing.publish(tmp_path, data)
    assert housing.load_housing(tmp_path) != data
    assert list((tmp_path / housing.TARGET).parent.iterdir()) == [
        tmp_path / housing.TARGET
    ]


def test_transient_errors_have_bounded_retries(monkeypatch):
    def fail(session, url):
        retry = session.get_adapter(url).max_retries
        assert retry.total == 2 and {429, 500, 503}.issubset(retry.status_forcelist)
        raise requests.Timeout("indisponível")

    monkeypatch.setattr(housing, "_fetch", fail)
    with pytest.raises(requests.Timeout):
        housing.collect()
