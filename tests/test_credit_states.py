from copy import deepcopy
from datetime import UTC, datetime
from pathlib import Path

import pytest

from observatorio import credit_states as states
from observatorio.client import TransientAPIError
from scripts import update_credit_states as update

NOW = datetime(2026, 1, 1, tzinfo=UTC)
MEMBERS = {key: sum(region == key for _, _, region in states.STATES) for key in states.REGIONS}


class Source:
    """Famílias devem 100 e empresas 50 em cada estado, com 4% e 1% de atraso."""

    def __init__(self, months=2):
        self.months, self.calls, self.values = months, [], {}
        for p in states.PLACES:
            n = 1 if p["region"] else MEMBERS[p["id"][2:]]
            for segment, balance, rate in (("PF", 100, "4.00"), ("PJ", 50, "1.00"), ("Total", 150, "3.00")):
                self.values[p["balance"][segment]] = str(balance * n)
                self.values[p["default"][segment]] = rate

    def fetch(self, code, start, end):
        self.calls.append(code)
        return [{"data": f"01/{m:02d}/2012", "valor": self.values[code]}
                for m in reversed(range(1, 1 + self.months)) if m >= (start.month if start.year == 2012 else 1)]


def test_catalog_matches_official_blocks():
    assert len(states.CODES) == len(set(states.CODES)) == 192
    assert states.CODES == [*range(14002, 14098), *range(15861, 15957)]
    names = [p["name"] for p in states.PLACES[:27]]
    assert MEMBERS == {"N": 7, "NE": 9, "CO": 4, "SE": 4, "S": 3}
    by_name = {p["name"]: p for p in states.PLACES}
    # Pontos conferidos com o nome oficial, um por bloco e nos pares mais fáceis de trocar.
    assert by_name["Amapá"]["balance"]["PF"] == 14004 and by_name["Amazonas"]["balance"]["PF"] == 14005
    assert by_name["Mato Grosso"]["balance"]["PJ"] == 14039 and by_name["Mato Grosso do Sul"]["balance"]["PJ"] == 14040
    assert by_name["Rondônia"]["balance"]["Total"] == 14077 and by_name["Roraima"]["default"]["PF"] == 15883
    assert by_name["Sergipe"]["default"]["PJ"] == 15918 and by_name["Tocantins"]["default"]["Total"] == 15951
    assert by_name["Sudeste"]["balance"]["PJ"] == 14091 and by_name["Sul"]["default"]["Total"] == 15956
    assert len(names) == len(set(names)) == 27 and len({p["id"] for p in states.PLACES}) == 32


def test_published_history():
    data = states.load_credit_states(Path(__file__).resolve().parents[1])
    assert data["dates"][0] == "2012-01-01" and len(data["dates"]) >= 178


def test_publish_revision_and_regression(tmp_path):
    data = states.collect(Source(), NOW)
    assert data["dates"] == ["2012-01-01", "2012-02-01"]
    assert states.publish(tmp_path, data)
    original = (tmp_path / states.FILE).read_bytes()
    assert not states.publish(tmp_path, {**data, "collected_at": "2026-01-02T00:00:00+00:00"})
    assert (tmp_path / states.FILE).read_bytes() == original
    with pytest.raises(ValueError, match="anterior"):
        states.publish(tmp_path, states.collect(Source(1), NOW))
    revised = deepcopy(data)
    revised["series"]["14002"][0] = 101
    assert states.publish(tmp_path, revised) and states.load_credit_states(tmp_path) == revised


@pytest.mark.parametrize("code,value,match", [
    (14002, "110", "não somam o total"), (15861, "9.00", "incompatíveis com a região"),
    (14083, "900", "não somam o total"), (14002, "0", "inválido"), (15861, "101", "inválido"), (15861, "NaN", "inválido"),
])
def test_rejects_values_that_do_not_add_up(code, value, match):
    source = Source()
    source.values[code] = value
    with pytest.raises(ValueError, match=match):
        states.collect(source, NOW)


def test_states_must_add_up_to_region():
    source = Source()
    for code in (14002, 14056):
        source.values[code] = str(int(source.values[code]) + 40)
    with pytest.raises(ValueError, match="incompatíveis com a região Norte"):
        states.collect(source, NOW)


def test_partial_release_waits():
    source = Source()
    fetch = source.fetch
    source.fetch = lambda code, start, end: fetch(code, start, end)[1 if code == 15956 else 0:]
    with pytest.raises(ValueError, match="divergente"):
        states.collect(source, NOW)


@pytest.mark.parametrize("change,calls", [(False, 5), (True, 1 + 192)])
def test_quick_check_downloads_everything_only_after_a_change(tmp_path, monkeypatch, change, calls):
    monkeypatch.setattr(update, "ROOT", tmp_path)
    states.publish(tmp_path, states.collect(Source(), NOW))
    source = Source(3 if change else 2)
    monkeypatch.setattr(update, "SGSClient", lambda *_, **__: source)
    assert update.main(quick=True) == 0
    assert len(source.calls) == calls


def test_source_failure_keeps_previous_file(tmp_path, monkeypatch):
    monkeypatch.setattr(update, "ROOT", tmp_path)
    states.publish(tmp_path, states.collect(Source(), NOW))
    before = (tmp_path / states.FILE).read_bytes()

    def fail(*_):
        raise TransientAPIError("fora do ar")
    source = Source()
    source.fetch = fail
    monkeypatch.setattr(update, "SGSClient", lambda *_, **__: source)
    assert update.main() == 75
    assert (tmp_path / states.FILE).read_bytes() == before
