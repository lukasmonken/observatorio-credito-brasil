from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote

import pytest

from observatorio import bank_rates as rates

NOW = datetime(2026, 12, 23, tzinfo=timezone.utc)
WEEK, MONTH = ("2026-12-03", "2026-12-09"), "2026-11-01"
VALUES = [("11111111", "BCO CARO", 10.0, 213.84), ("22222222", " BCO BARATO ", 1.0, 12.68)]


def responses():
    banks = [{"cnpj8": code, "InstituicaoFinanceira": name, "TaxaJurosAoMes": m, "TaxaJurosAoAno": a}
             for code, name, m, a in VALUES]
    weekly = [{**bank, "InicioPeriodo": WEEK[0], "FimPeriodo": WEEK[1], "Segmento": rates.SEGMENTS[p["segment"]],
               "Modalidade": p["official"]} for p in rates.PRODUCTS if p["frequency"] == "W" for bank in banks]
    # Modalidade fora do recorte: ignorada.
    weekly.append({**weekly[0], "Modalidade": "Vendor - Prefixado", "cnpj8": "99999999"})
    monthly = [{**bank, "anoMes": MONTH[:7], "Modalidade": p["official"]}
               for p in rates.PRODUCTS if p["frequency"] == "M" for bank in banks]
    dates = [{"inicioPeriodo": a, "fimPeriodo": b, "tipoModalidade": kind} for a, b, kind in (
        ("2026-12-02", "2026-12-08", "D"), (*WEEK, "D"), ("2026-10-01", "2026-10-31", "M"), (MONTH, "2026-11-30", "M"))]
    return {"ConsultaDatas": dates, "TaxasJurosDiariaPorInicioPeriodo": weekly, "TaxasJurosMensalPorMes": monthly}


@pytest.fixture
def source(monkeypatch):
    data, urls = responses(), []

    def fetch(session, url):
        urls.append(unquote(url))
        return {"value": data[url.removeprefix(rates.API).split("?")[0]]}
    monkeypatch.setattr(rates, "fetch_json", fetch)
    return data, urls


def test_collects_latest_periods_in_order(source):
    data = rates.collect(None, NOW)
    assert data["week"] == list(WEEK) and data["month"] == MONTH
    assert data["banks"] == {"11111111": "BCO CARO", "22222222": "BCO BARATO"}
    assert len(data["products"]) == 17
    assert all([row[0] for row in p["rows"]] == ["22222222", "11111111"] for p in data["products"])
    assert "InicioPeriodo eq '2026-12-03'" in source[1][1] and "anoMes eq '2026-11'" in source[1][2]


def test_personal_and_business_overdraft_are_separate(source):
    for row in source[0]["TaxasJurosDiariaPorInicioPeriodo"]:
        if row["Modalidade"].startswith("Cheque especial") and row["Segmento"] == "PESSOA JURÍDICA":
            row.update(TaxaJurosAoMes=2.0, TaxaJurosAoAno=26.82)
    products = {p["id"]: p for p in rates.collect(None, NOW)["products"]}
    assert products["overdraft"]["rows"][0][2] == 12.68
    assert products["overdraft_business"]["rows"][0][2] == 26.82


@pytest.mark.parametrize("change", [
    lambda s: s["TaxasJurosDiariaPorInicioPeriodo"].clear(),
    lambda s: s["TaxasJurosDiariaPorInicioPeriodo"].pop(0) and s["TaxasJurosDiariaPorInicioPeriodo"].pop(0),
    lambda s: s["TaxasJurosDiariaPorInicioPeriodo"].append(s["TaxasJurosDiariaPorInicioPeriodo"][0]),
    lambda s: s["TaxasJurosDiariaPorInicioPeriodo"][0].update(FimPeriodo="2026-12-10"),
    lambda s: s["TaxasJurosDiariaPorInicioPeriodo"][0].update(TaxaJurosAoAno=100.0),
    lambda s: s["TaxasJurosDiariaPorInicioPeriodo"][0].update(TaxaJurosAoAno=None),
    lambda s: s["TaxasJurosDiariaPorInicioPeriodo"][0].update(TaxaJurosAoMes=-1.0),
    lambda s: s["TaxasJurosDiariaPorInicioPeriodo"][0].update(cnpj8="123"),
    lambda s: s["TaxasJurosMensalPorMes"][0].update(anoMes="2026-10"),
    lambda s: s["ConsultaDatas"].pop() and s["ConsultaDatas"].pop(),
])
def test_rejects_missing_repeated_or_incoherent_rates(source, change):
    change(source[0])
    with pytest.raises((ValueError, TypeError)):
        rates.collect(None, NOW)


def test_partial_page_is_rejected(monkeypatch):
    monkeypatch.setattr(rates, "fetch_json", lambda *_: {"value": [{}], "@odata.nextLink": "x"})
    with pytest.raises(ValueError, match="parcial"):
        rates.collect(None, NOW)


def test_publish_ignores_same_data_and_blocks_regression(source, tmp_path):
    data = rates.collect(None, NOW)
    assert rates.publish(tmp_path, data)
    before = (tmp_path / rates.FILE).read_bytes()
    assert not rates.publish(tmp_path, {**data, "collected_at": "2026-12-24T00:00:00+00:00"})
    with pytest.raises(ValueError, match="anteriores"):
        rates.publish(tmp_path, {**data, "week": ["2026-12-02", "2026-12-08"]})
    assert (tmp_path / rates.FILE).read_bytes() == before
    newer = deepcopy(data)
    newer["week"] = ["2026-12-04", "2026-12-10"]
    assert rates.publish(tmp_path, newer) and rates.load_bank_rates(tmp_path) == newer


def test_sudden_loss_of_coverage_keeps_previous_file(source, tmp_path):
    data = rates.collect(None, NOW)
    large = deepcopy(data)
    for i in range(3):
        code = f"3333333{i}"
        large["banks"][code] = "BCO"
        for item in large["products"]:
            item["rows"].append([code, 20.0, 791.61])
    assert rates.publish(tmp_path, large)
    with pytest.raises(ValueError, match="metade"):
        rates.publish(tmp_path, {**data, "week": ["2026-12-04", "2026-12-10"]})
    assert rates.load_bank_rates(tmp_path) == large


def test_published_file_covers_every_product():
    data = rates.load_bank_rates(Path(__file__).resolve().parents[1])
    assert len(data["banks"]) > 100 and all(len(p["rows"]) >= 5 for p in data["products"])
