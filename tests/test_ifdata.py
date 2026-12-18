"""Invariantes do IFData com casos locais que não dependem do serviço Olinda."""

from datetime import date
from pathlib import Path
import json

import pytest

from observatorio import ifdata as api

STAMP = "2026-12-17T14:00:00+00:00"
Q = "202609"
CODE = "C0080099"


def info(q=Q):
    return [{"c0": "1000080099", "c1": q, "c2": "EXEMPLO", "c4": "C", "c5": "Conglomerado"}]


def accounts(report="5", q=Q):
    raw = {"basel": .156, "pr": 156000000, "rwa": 1000000000, "cet1": None,
           "tier1": .13, "assets": 4700000000, "equity": 0, "loans": None, "profit": -13000}
    return [{"CodInst": CODE, "AnoMes": q, "NumeroRelatorio": report, "TipoInstituicao": 1,
             "Conta": c, "NomeColuna": api.FIELDS[c][1], "Saldo": raw[api.FIELDS[c][0]]}
            for c in api.REPORTS[report]]


def test_original_rates_money_missing_zero_negative():
    cap = accounts()
    rows = api.normalize(Q, info(), cap * 3, accounts("1"))
    assert rows == [["2026-09-01", CODE, "EXEMPLO", "group", 15.6, None, 13, 156000000,
                     1000000000, 4700000000, 0, None, -13000, ""]]
    cap[2]["Saldo"] = .16
    row = api.normalize(Q, info(), cap, accounts("1"))[0]
    assert row[4] == 16
    assert "PR e RWA" in row[-1] and "Resumo" in row[-1]


def test_registry_defines_perimeter_even_for_c_prefix():
    reg = [dict(info("201503")[0], c4="I", c5="Instituição independente")]
    row = api.normalize("201503", reg, accounts(q="201503"))[0]
    assert row[1:4] == [CODE, "EXEMPLO", "independent"]
    assert row[9:-1] == [None] * 4
    with pytest.raises(ValueError, match="sem cadastro"):
        api.normalize(Q, [], accounts(), accounts("1"))
    with pytest.raises(ValueError, match="Cadastro"):
        api.normalize(Q, info() * 2, accounts(), accounts("1"))


@pytest.mark.parametrize("edit", [
    {"TipoInstituicao": 2}, {"AnoMes": "202606"}, {"NumeroRelatorio": "1"},
    {"Conta": "123"}, {"NomeColuna": "Outra conta"}, {"Saldo": float("nan")}, {"Saldo": False},
])
def test_bad_source_is_rejected(edit):
    records = accounts()
    records[0].update(edit)
    with pytest.raises(ValueError):
        api.normalize(Q, info(), records, accounts("1"))


def test_incomplete_and_conflicting_duplicates():
    records = accounts()
    with pytest.raises(ValueError, match="incompleto"):
        api.normalize(Q, info(), records[:-1], accounts("1"))
    with pytest.raises(ValueError, match="Duplicata"):
        api.normalize(Q, info(), records + [dict(records[0], Saldo=0)], accounts("1"))


def test_paginated_olinda_rebuilds_url(monkeypatch):
    seen = []
    cap = accounts()

    def fetch(_, url):
        seen.append(url)
        return {"value": cap[:3], "@odata.nextLink": "https://invalid.example/"} if len(seen) == 1 else {"value": cap[3:]}

    monkeypatch.setattr(api, "_get", fetch)
    assert api.report(None, Q, "5") == cap
    assert len(seen) == 2 and "$skip=3" in seen[1] and seen[1].startswith(api.ODATA)
    assert "TipoInstituicao=1" in seen[1] and "$orderby=CodInst,Conta" in seen[1]


def test_release_deadlines():
    assert api.quarters(date(2015, 5, 29)) == []
    assert api.quarters(date(2015, 5, 30)) == ["201503"]
    assert api.quarters(date(2026, 3, 30))[-1] == "202509"
    assert api.quarters(date(2026, 3, 31))[-1] == "202512"
    assert api.quarters(date(2026, 12, 17))[-1] == Q


def test_revision_is_atomic_idempotent_and_preserves_quarters(tmp_path, monkeypatch):
    calls = []
    revision = False

    def fetch(_, url):
        if "ListaDeRelatorio" in url:
            return {"value": [{"NumeroRelatorio": "1", "NomeRelatorio": "Resumo"},
                              {"NumeroRelatorio": "5", "NomeRelatorio": "Informações de Capital"}]}
        if "/cadastro" in url:
            q = url.split("/cadastro")[1][:6]
            calls.append(q)
            return info(q)
        q = url.split("AnoMes=")[1][:6]
        records = accounts("5" if "%275%27" in url else "1", q)
        if revision and q == "202506":
            records[0]["Saldo"] = 100
        return {"value": records}

    monkeypatch.setattr(api, "_get", fetch)
    today = date(2026, 12, 18)
    api.publish(tmp_path, api.collect(None, today))
    previous = api.load_ifdata(tmp_path)
    calls.clear()
    assert not api.publish(tmp_path, api.collect(None, today, previous))
    assert calls == ["202509", "202512", "202603", "202606", "202609"]
    revision = True
    assert api.publish(tmp_path, api.collect(None, today, previous, full=True))
    revised = api.load_ifdata(tmp_path)
    assert len(revised["rows"]) == 47 and revised["rows_sha256"] != previous["rows_sha256"]
    assert revised["rows"][0] == previous["rows"][0]
    with pytest.raises(ValueError, match="cobertura"):
        api.publish(tmp_path, api.package(revised["rows"][:-1], STAMP))
    with pytest.raises(ValueError, match="Trimestre"):
        api.publish(tmp_path, api.package(revised["rows"][:1] + revised["rows"][2:], STAMP))
    revised["rows"][-1][4] = 0
    with pytest.raises(ValueError, match="integridade"):
        api.publish(tmp_path, revised)
    assert api.load_ifdata(tmp_path)["rows"][-1][4] == 15.6


def test_checked_in_dataset_and_reconciliation():
    root = Path(__file__).resolve().parents[1]
    data = api.load_ifdata(root)
    dates = {r[0] for r in data["rows"]}
    assert min(dates) == "2015-03-01" and max(dates) >= "2026-09-01"
    for code in (CODE, "C0080329"):
        row = next(r for r in data["rows"] if r[0] == "2026-09-01" and r[1] == code)
        assert row[3] == "group" and row[4] == pytest.approx(row[7] / row[8] * 100)
    assert len(json.dumps(data).encode()) < 20 * 1024 * 1024
