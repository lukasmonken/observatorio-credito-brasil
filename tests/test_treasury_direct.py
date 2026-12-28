import copy
from datetime import UTC, datetime
from pathlib import Path

import pytest
import requests

from observatorio import treasury_direct as direct
from scripts import update_treasury_direct as update

NOW = datetime(2026, 12, 28, tzinfo=UTC)


@pytest.fixture(scope="module")
def published():
    return direct.load_treasury_direct(Path(__file__).resolve().parents[1])


def test_published_file(published):
    assert published["date"] >= "2026-12-23" and len(published["titles"]) >= 20
    title = next(t for t in published["titles"] if t["kind"] == "Tesouro IPCA+" and t["maturity"] == "2050-08-15")
    # Valor conferido no arquivo do Tesouro em 28/12/2026.
    assert ["2026-11-30", 7.19, 906.85] in title["history"]


def files(change=None):
    """Arquivos pequenos no formato da fonte: três títulos principais e 20 do Educa+."""
    kinds = [("Tesouro Selic", 2031, "0,11", "20.503,43"), ("Tesouro Prefixado", 2029, "13,47", "777,06"), ("Tesouro IPCA+", 2032, "7,39", "3223,08"),
             ("Tesouro Renda+ Aposentadoria Extra", 2049, "7,24", "2107,00"), *(("Tesouro Educa+", y, "7,00", "2000,00") for y in range(2031, 2051))]
    prices = [[k, f"01/01/{y}", day, rate, rate, price, price, price] for day in ("30/11/2026", "22/12/2026", "23/12/2026") for k, y, rate, price in kinds]
    sales = [[k.replace("Renda+ Aposentadoria Extra", "RendA+"), f"01/01/{y}", "23/12/2026"] for k, y, *_ in kinds if y != 2050]
    # Um título vendido só em 2020 fica fora: contam os últimos cinco dias com venda.
    sales += [["Tesouro Selic", "01/01/2031", f"{day}/12/2026"] for day in (17, 18, 21, 22)]
    sales += [["Tesouro Reserva", "01/01/2036", "23/12/2026"], ["Tesouro Selic", "01/03/2027", "02/01/2020"]]
    if change:
        change(prices, sales)
    return [("\n".join(";".join(row) for row in [fields, *rows]) + "\n").encode() for fields, rows in ((direct.PRICE_FIELDS, prices), (direct.SALE_FIELDS, sales))]


@pytest.fixture
def serve(monkeypatch):
    def apply(change=None):
        prices, sales = files(change)
        monkeypatch.setattr(direct, "_download", lambda _, url: prices if url == direct.PRICES else sales)
    return apply


def test_collect_and_publish(tmp_path, serve):
    serve()
    data = direct.collect(None, NOW)
    by = {(t["kind"], t["maturity"][:4]): t for t in data["titles"]}
    assert data["date"] == "2026-12-23" and data["unpriced"] == [["Tesouro Reserva", "2036-01-01"]]
    assert by["Tesouro Renda+", "2049"]["offered"] and not by["Tesouro Educa+", "2050"]["offered"]
    assert by["Tesouro Selic", "2031"]["buy_price"] == 20503.43
    # Um registro por mês, sempre o último dia.
    assert [row[0] for row in by["Tesouro IPCA+", "2032"]["history"]] == ["2026-11-30", "2026-12-23"]
    assert direct.publish(tmp_path, data)
    assert not direct.publish(tmp_path, {**data, "collected_at": datetime(2026, 12, 29, tzinfo=UTC).isoformat()})
    serve(lambda p, s: p.__delitem__(slice(48, None)))
    with pytest.raises(ValueError, match="anterior"):
        direct.publish(tmp_path, direct.collect(None, NOW))


def test_implied_pairs_month_end_titles():
    def row(kind, maturity, day, rate, price="900,00"):
        return dict(zip(direct.PRICE_FIELDS, (kind, maturity, day, rate, rate, price, price, price), strict=True))

    pre, real, day = "Tesouro Prefixado", "Tesouro IPCA+", "30/04/2019"
    prices = [row(pre, "01/01/2021", day, "7,00"), row(real, "15/05/2019", day, "0,50"), row(real, "15/08/2020", day, "3,00"),
              # Fora: prazo curto, vencimento sem par, preço zero e dia que não é o último do mês.
              row(pre, "01/07/2019", day, "6,40"), row(pre, "01/01/2025", day, "8,50"), row(pre, "01/01/2022", day, "7,50", "0,00"),
              row(pre, "01/01/2021", "29/04/2019", "7,10")]
    dates = {text: direct._iso(text) for r in prices for text in (r["Data Base"], r["Data Vencimento"])}
    assert direct.implied(prices, dates) == [["2019-04-30", "2021-01-01", 7.0, "2020-08-15", 3.0]]


def test_published_implied_history(published):
    months = [row[0][:7] for row in published["implied"]]
    assert months[0] == "2011-01" and months[-1] == published["date"][:7]
    broken = copy.deepcopy(published)
    broken["implied"].append(broken["implied"][-1])
    with pytest.raises(ValueError, match="fora de ordem"):
        direct.validate(broken)
    broken["implied"] = [["2020-01-31", "2023-01-01", 80.0, "2022-08-15", 2.0]]
    with pytest.raises(ValueError, match="fora do esperado"):
        direct.validate(broken)


def test_zero_price_is_skipped(serve):
    serve(lambda p, s: p[5].__setitem__(6, "0,00"))
    title = next(t for t in direct.collect(None, NOW)["titles"] if t["maturity"] == "2032-01-01" and t["kind"] == "Tesouro Educa+")
    assert [row[0] for row in title["history"]] == ["2026-12-23"]


@pytest.mark.parametrize("change,match", [
    (lambda p, s: p[49].__setitem__(5, "900,00"), "Preço incompatível"),
    (lambda p, s: p.append(list(p[-1])), "repetido"),
    (lambda p, s: p.__delitem__(slice(55, None)), "incompleta"),
    (lambda p, s: s.__delitem__(1), "Faltam títulos"),
    (lambda p, s: [row.__setitem__(2, "01/10/2026") for row in s], "datas distantes"),
    (lambda p, s: p[48].__setitem__(3, "99,00"), "fora do esperado"),
])
def test_rejects_inconsistent_source(serve, change, match):
    serve(change)
    with pytest.raises(ValueError, match=match):
        direct.collect(None, NOW)


def test_unexpected_columns():
    with pytest.raises(ValueError, match="Colunas"):
        direct._read(b"a;b\n1;2\n", direct.PRICE_FIELDS)


def test_rejects_history_that_does_not_end_today(published):
    data = copy.deepcopy(published)
    data["titles"][0]["history"].pop()
    with pytest.raises(ValueError, match="Histórico"):
        direct.validate(data)


@pytest.mark.parametrize("error,code", [(requests.ConnectionError("fora"), 75), (ValueError("ruim"), 1)])
def test_failure_preserves_published_file(tmp_path, monkeypatch, capsys, error, code):
    def fail(*_):
        raise error

    monkeypatch.setattr(update, "ROOT", tmp_path)
    monkeypatch.setattr(update, "collect", fail)
    assert update.main() == code
    assert "Coleta preservada" in capsys.readouterr().err
    assert not (tmp_path / direct.FILE).exists()
