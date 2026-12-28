from copy import deepcopy
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
import re
from urllib.parse import unquote

import pytest

from observatorio import bank_rates_history as history

NOW = datetime(2018, 6, 20, tzinfo=timezone.utc)
BANKS = {"11111111": 26.82, "22222222": 12.68, "33333333": 0.0}


def windows(last):
    """Períodos de cinco dias úteis que começam em cada dia útil, até o que termina em `last`."""
    days = [d for i in range(400) if (d := history.START + timedelta(days=i)).weekday() < 5]
    return [(a.isoformat(), b.isoformat()) for a, b in zip(days, days[4:], strict=False) if b <= last]


class Source:
    """Responde como a API: aplica os filtros de data da consulta."""

    def __init__(self, last=date(2018, 6, 8), homes=5, rates=BANKS):
        self.windows, self.homes, self.rates, self.urls, self.change = windows(last), homes, rates, [], lambda name, rows: rows

    def __call__(self, session, url):
        url = unquote(url)
        self.urls.append(url)
        name, limits = url.removeprefix(history.API).split("?")[0], re.findall(r"'([\d-]+)'", url)
        months = [f"2018-{m:02d}" for m in range(1, self.homes + 1)]
        if name == "ConsultaDatas":
            rows = [{"inicioPeriodo": a, "fimPeriodo": b, "tipoModalidade": "D"} for a, b in self.windows if a >= limits[0]]
            rows += [{"inicioPeriodo": m + "-01", "fimPeriodo": history._last_day(m), "tipoModalidade": "M"} for m in months if m + "-01" >= limits[0]]
        elif name == "TaxasJurosDiariaPorInicioPeriodo":
            rows = [{"InicioPeriodo": a, "FimPeriodo": b, "Segmento": segment, "Modalidade": official, **self.bank(code)}
                    for a, b in self.windows if a >= limits[0] and b <= limits[1] for segment, official in history.WEEKLY for code in self.rates]
        else:
            rows = [{"anoMes": m, "Modalidade": official, **self.bank(code)} for m in months if m >= limits[0] for official in history.MONTHLY for code in self.rates]
        return {"value": self.change(name, rows)}

    def bank(self, code):
        annual = self.rates[code]
        return {"cnpj8": code, "InstituicaoFinanceira": f" BCO {code[0]} ", "TaxaJurosAoAno": annual, "TaxaJurosAoMes": round(100 * ((1 + annual / 100) ** (1 / 12) - 1), 2)}


@pytest.fixture
def source(monkeypatch):
    fake = Source()
    monkeypatch.setattr(history, "fetch_json", lambda *args: fake(*args))
    return fake


def test_average_uses_monthly_rates():
    assert history.average([15.37]) == 15.37
    assert history.average([12.68, 12.68]) == 12.68
    # 1% e 3% ao mês dão 2% ao mês.
    assert history.average([100 * (1.01 ** 12 - 1), 100 * (1.03 ** 12 - 1)]) == round(100 * (1.02 ** 12 - 1), 2)


def test_collects_every_month_and_marks_the_open_one(source):
    data = history.collect(None, NOW)
    assert data["dates"] == [f"2018-{m:02d}-01" for m in range(1, 7)]
    assert data["complete"] == {"W": "2018-05-01", "M": "2018-05-01"} and data["until"] == "2018-06-08"
    assert data["series"]["personal"] == {"11111111": [0] + [26.82] * 6, "22222222": [0] + [12.68] * 6, "33333333": [0] + [0.0] * 6}
    assert data["series"]["home_market"]["11111111"] == [0] + [26.82] * 5
    assert data["banks"]["11111111"] == "BCO 1"


def test_month_closes_only_after_a_period_ends_in_the_next(source):
    source.windows = windows(date(2018, 5, 31))
    assert history.collect(None, NOW)["complete"]["W"] == "2018-04-01"
    source.windows = windows(date(2018, 6, 1))
    assert history.collect(None, NOW)["complete"]["W"] == "2018-05-01"


def test_next_collection_keeps_old_months_and_rereads_recent_ones(source, tmp_path):
    source.windows = windows(date(2018, 5, 18))
    first = history.collect(None, NOW)
    assert history.publish(tmp_path, first)
    source.windows, source.rates, source.urls = windows(date(2018, 6, 8)), {**BANKS, "11111111": 42.58}, []
    second = history.collect(None, NOW, first)
    assert second["series"]["personal"]["11111111"] == [0, 26.82, 26.82, 42.58, 42.58, 42.58, 42.58]
    assert not any("'2018-02-01'" in url for url in source.urls)
    assert history.publish(tmp_path, second) and not history.publish(tmp_path, {**second, "collected_at": "2018-06-21T00:00:00+00:00"})
    with pytest.raises(ValueError, match="menor"):
        history.publish(tmp_path, first)
    assert history.load_bank_rates_history(tmp_path) == second



@pytest.mark.parametrize("change", [
    lambda name, rows: rows + rows[:1] if name == "TaxasJurosDiariaPorInicioPeriodo" else rows,
    lambda name, rows: [{**r, "TaxaJurosAoAno": 99.0} for r in rows] if name == "TaxasJurosDiariaPorInicioPeriodo" else rows,
    lambda name, rows: [{**r, "TaxaJurosAoMes": None} for r in rows] if name == "TaxasJurosMensalPorMes" else rows,
    lambda name, rows: [r for r in rows if r["InicioPeriodo"] != "2018-03-05"] if name == "TaxasJurosDiariaPorInicioPeriodo" else rows,
    lambda name, rows: [r for r in rows if not r["inicioPeriodo"].startswith("2018-03")] if name == "ConsultaDatas" else rows,
    lambda name, rows: [r for r in rows if r["cnpj8"] == "11111111"] if name == "TaxasJurosDiariaPorInicioPeriodo" else rows,
    lambda name, rows: [],
])
def test_rejects_partial_or_wrong_source(source, change):
    source.change = change
    with pytest.raises((ValueError, TypeError)):
        history.collect(None, NOW)


@pytest.mark.parametrize("change", [
    lambda d: d["dates"].pop(1), lambda d: d.update(until="2018-07-01"), lambda d: d["complete"].update(W="2018-01-01"),
    lambda d: d["series"].pop("personal"), lambda d: d["series"]["personal"]["11111111"].append(1.0), lambda d: d["series"]["personal"]["11111111"].__setitem__(2, -1),
    lambda d: d["banks"].update({"99999999": "BCO"}),
])
def test_rejects_changed_file(source, change):
    data = deepcopy(history.collect(None, NOW))
    change(data)
    with pytest.raises(ValueError):
        history.validate(data)


def test_published_history_covers_every_product():
    data = history.load_bank_rates_history(Path(__file__).resolve().parents[1])
    assert data["dates"][0] == "2018-01-01" and len(data["banks"]) > 150
    assert [p["id"] for p in history.PRODUCTS] == list(data["series"])
