from copy import deepcopy
from datetime import UTC, datetime
from pathlib import Path

import pytest

from observatorio import credit_detail as credit
from observatorio.client import TransientAPIError
from scripts import update_credit_detail as update


class Source:
    def __init__(self, months=2):
        self.months = months

    def fetch(self, code, start, end):
        return [
            {
                "data": f"01/{month:02d}/2011",
                "valor": "100" if code in credit.TOTALS.values() else "1",
            }
            for month in reversed(range(3, 3 + self.months))
        ]


NOW = datetime(2026, 1, 1, tzinfo=UTC)


def test_published_history_and_distinct_modalities():
    data = credit.load_credit_detail(Path(__file__).resolve().parents[1])
    assert len(data["dates"]) >= 188
    assert data["totals"] == {"PF": 20570, "PJ": 20543}
    assert len(data["series"]) == len(credit.CODES) == 62
    rates = {m["rate"] for m in data["modalities"]}
    # Totais de cartão, bens e crédito pessoal não entram como modalidade.
    assert len(rates) == 16 and rates.isdisjoint({20740, 20718, 22021, 22024, 20730, 20751, 20748})
    balances = {m["balance"] for m in data["modalities"]}
    assert len(balances) == len(data["modalities"]) == 16
    # Não misturar os totais de cartão, bens e crédito pessoal com suas modalidades.
    assert balances.isdisjoint({20564, 20590, 20555, 20583, 20580})
    assert sum(m["term"] is not None for m in data["modalities"]) == 12


def test_no_rewrite_on_same_data_revision_and_regression(tmp_path):
    data = credit.collect(Source(), NOW)
    assert data["dates"] == ["2011-03-01", "2011-04-01"]
    assert credit.publish(tmp_path, data)
    target = tmp_path / credit.FILE
    original = target.read_bytes()
    revised = deepcopy(data)
    revised["collected_at"] = "2026-01-02T00:00:00Z"
    assert not credit.publish(tmp_path, revised)
    assert target.read_bytes() == original
    revised["series"]["21119"][0] = 0
    assert credit.publish(tmp_path, revised)
    assert credit.load_credit_detail(tmp_path) == revised
    with pytest.raises(ValueError, match="anterior"):
        credit.publish(tmp_path, data)
    with pytest.raises(ValueError, match="anterior"):
        credit.publish(tmp_path, credit.collect(Source(1), NOW))
    assert credit.load_credit_detail(tmp_path) == revised


@pytest.mark.parametrize(
    "code,value",
    [
        ("20570", 0),
        ("20543", 8),
        ("20550", -1),
        ("21119", 101),
        ("22022", 0),
        ("22022", 2000),
        ("20879", float("nan")),
        ("20879", True),
        ("21089", None),
    ],
)
def test_rejects_invalid_balances_or_rates(tmp_path, code, value):
    data = credit.collect(Source(), NOW)
    credit.publish(tmp_path, data)
    data["series"][code][0] = value
    with pytest.raises(ValueError):
        credit.publish(tmp_path, data)
    assert credit.load_credit_detail(tmp_path) == credit.collect(Source(), NOW)


@pytest.mark.parametrize("kind", ["partial", "duplicate", "gap"])
def test_rejects_missing_duplicate_or_discontinuous_months(kind):
    class Invalid(Source):
        def fetch(self, code, start, end):
            rows = super().fetch(code, start, end)
            if kind == "partial" and code == 20579:
                rows.pop()
            if kind == "duplicate":
                rows.append(rows[0])
            if kind == "gap":
                rows[0]["data"] = "01/05/2011"
            return rows

    with pytest.raises(ValueError):
        credit.collect(Invalid(), NOW)


def test_network_error_keeps_previous_file(monkeypatch, tmp_path):
    class Offline:
        def __init__(self, *args, **kwargs):
            assert kwargs["attempts"] == 3

        def fetch(self, *args):
            raise TransientAPIError("temporariamente indisponível")

    monkeypatch.setattr(update, "ROOT", tmp_path)
    monkeypatch.setattr(update, "SGSClient", Offline)
    credit.publish(tmp_path, credit.collect(Source(), NOW))
    path = tmp_path / credit.FILE
    before = path.read_bytes()
    assert update.main() == 75
    assert path.read_bytes() == before


def test_backup_without_rates_stays_valid_and_is_upgraded(tmp_path):
    current = credit.collect(Source(), NOW)
    assert current["series"]["22022"] == [1, 1]
    old = {**current, "schema_version": 1, "modalities": credit.WITHOUT_RATES,
           "series": {k: v for k, v in current["series"].items() if int(k) not in {m["rate"] for m in credit.MODALITIES}}}
    assert len(old["series"]) == 46
    assert credit.publish(tmp_path, old) and credit.load_credit_detail(tmp_path) == old
    # Sem os juros, a verificação rápida não basta.
    assert not update.unchanged(None, old, NOW)
    assert credit.publish(tmp_path, current) and credit.load_credit_detail(tmp_path) == current
    with pytest.raises(ValueError, match="Cobertura"):
        credit.validate({**current, "series": old["series"]})
    with pytest.raises(ValueError, match="Catálogo"):
        credit.validate({**old, "modalities": credit.MODALITIES})


def test_quick_collection_checks_both_totals_and_detects_releases():
    previous = credit.collect(Source(), NOW)
    calls = []

    class Totals:
        def fetch(self, code, start, end):
            calls.append(code)
            return [{"data": "01/04/2011", "valor": "100"}]

    assert update.unchanged(Totals(), previous, NOW)
    assert calls == list(credit.TOTALS.values())
    assert not update.unchanged(Source(3), previous, NOW)
    previous["series"][str(credit.TOTALS["PJ"])][-1] = 101
    assert not update.unchanged(Totals(), previous, NOW)
