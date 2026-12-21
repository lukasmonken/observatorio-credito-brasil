"""Cálculo e publicação do cenário Focus sem depender da rede ou da última coleta."""

from copy import deepcopy
from datetime import date, timedelta
from urllib.parse import parse_qs, urlsplit

import pytest

from observatorio import focus


# Datas das decisões ordinárias, em ordem de R1 a R8.
CALENDAR = {
    "2025": [
        "2025-01-29",
        "2025-03-19",
        "2025-05-07",
        "2025-06-18",
        "2025-07-30",
        "2025-09-17",
        "2025-11-05",
        "2025-12-10",
    ],
    "2026": [
        "2026-01-28",
        "2026-03-18",
        "2026-04-29",
        "2026-06-17",
        "2026-08-05",
        "2026-09-16",
        "2026-11-04",
        "2026-12-09",
    ],
}


@pytest.fixture
def row():
    return {
        "survey_date": "2025-12-30",
        "initial_target": 12,
        "selic": {f"R{i}/2026": 12 for i in range(1, 9)},
        "ipca": {f"2026-{i:02d}-01": 0.5 for i in range(1, 13)},
    }


def test_compound_annual_selic_and_monthly_ipca_before_fisher(row):
    result = focus.project(row, CALENDAR)
    assert result["date"] == "2025-12-01"
    assert result["window_start"] == "2026-01-01"
    assert result["window_end"] == "2026-12-31"
    assert result["business_days"] == 249
    nominal = 1.12 ** (249 / 252)
    prices = 1.005**12
    assert result["nominal"] == pytest.approx(100 * (nominal - 1))
    assert result["ipca"] == pytest.approx(100 * (prices - 1))
    assert result["real_rate"] == pytest.approx(100 * (nominal / prices - 1))
    assert result["real_rate"] != pytest.approx(result["nominal"] - result["ipca"])
    assert result["estimated_calendar"] is False


@pytest.mark.parametrize(
    "segment,days", list(enumerate([19, 33, 28, 33, 35, 29, 33, 24, 15]))
)
def test_each_target_applies_only_to_its_own_business_days(row, segment, days):
    # A reunião de 28/01 ainda usa a taxa anterior, que vigora 19 dias úteis.
    row["initial_target"] = 10 if not segment else 0
    row["selic"] = {f"R{i}/2026": 10 if segment == i else 0 for i in range(1, 9)}
    result = focus.project(row, CALENDAR)
    assert result["nominal"] == pytest.approx(100 * (1.10 ** (days / 252) - 1))


def test_decision_on_survey_date_sets_rate_before_window(row):
    row["survey_date"] = "2025-12-10"
    row["initial_target"] = 4
    row["selic"]["R8/2025"] = 8
    row["ipca"]["2026-02-01"] = -0.25
    result = focus.project(row, CALENDAR)
    assert result["meetings"][0][:3] == ["R8/2025", "2025-12-10", 8]
    assert result["nominal"] == pytest.approx(
        100 * (1.08 ** (19 / 252) * 1.12 ** (230 / 252) - 1)
    )
    assert result["ipca"] == pytest.approx(100 * (1.005**11 * 0.9975 - 1))


def test_projected_target_changes_only_after_last_business_day(row):
    # Sexta-feira 30/01 encerra o mês. A nova taxa passa a valer em fevereiro.
    calendar = deepcopy(CALENDAR)
    calendar["2026"][0] = "2026-01-30"
    row["selic"]["R1/2026"] = 10
    result = focus.project(row, calendar)
    assert result["closing_targets"] == [(12, False), (10, False)] + [(12, False)] * 10


def test_early_forecast_cannot_use_later_calendar_or_actual_target(sources):
    selic, ipca, history, schedules, as_of = sources
    first = focus.build_inputs(selic, ipca, history, schedules, as_of)
    january = focus.project(first["rows"][0], first["calendar"])
    assert january["closing_targets"] == [(6, False)] + [(9, False)] * 10 + [(9, True)]
    # As decisões de fevereiro em diante e a agenda de 2026 eram desconhecidas.
    for item in history:
        if item["DataInicioVigencia"] > "2025-01-31":
            item["MetaSelic"] = 20
    schedules[2026][0] = date(2026, 2, 4)
    changed = focus.build_inputs(selic, ipca, history, schedules, as_of)
    assert focus.project(changed["rows"][0], changed["calendar"]) == january


@pytest.mark.parametrize("year,cutoff", [(2010, 10), (2011, 10), (2012, 6), (2025, 6)])
def test_next_year_dates_use_only_the_schedule_known_at_cutoff(year, cutoff):
    calendar = {str(year): [f"{year}-01-28"], str(year + 1): [f"{year + 1}-01-20"]}
    expected = date(year, 1, 28) + timedelta(weeks=52)
    key = f"R1/{year + 1}"
    assert list(focus.meetings(date(year, cutoff, 1), calendar)) == [
        (key, expected, True)
    ]
    assert list(focus.meetings(date(year, cutoff + 1, 1), calendar)) == [
        (key, date(year + 1, 1, 20), False)
    ]


@pytest.mark.parametrize("field,key", [("ipca", "2026-02-01"), ("selic", "R4/2026")])
def test_cannot_replace_a_missing_month_or_meeting_with_another(row, field, key):
    del row[field][key]
    row[field]["2027-01-01" if field == "ipca" else "R1/2027"] = 5
    with pytest.raises(ValueError, match="incompleta"):
        focus.project(row, CALENDAR)


@pytest.mark.parametrize(
    "invalid", [None, False, "3.5", float("nan"), float("inf"), -100, -110]
)
def test_invalid_compounding_factors(row, invalid):
    row["ipca"]["2026-03-01"] = invalid
    with pytest.raises(ValueError):
        focus.project(row, CALENDAR)


def _events():
    return [
        {"evento": "Reunião do Copom", "dataEvento": day.isoformat() + "T12:00:00Z"}
        for decision in map(date.fromisoformat, CALENDAR["2026"])
        for day in (decision - timedelta(days=1), decision)
    ]


def test_agenda_finds_second_day_and_ignores_other_events(monkeypatch):
    def fetch(session, url):
        assert url.startswith(focus.CALENDAR)
        params = parse_qs(urlsplit(url).query)
        assert params["lista"] == ["Reuniões do Copom"]
        assert params["inicioAgenda"] == ["'2026-01-01'"]
        assert params["fimAgenda"] == ["'2026-12-31'"]
        return {"conteudo": _events()[::-1] + [{"evento": "Ata do Copom"}]}

    monkeypatch.setattr(focus, "fetch_json", fetch)
    assert focus.agenda(None, 2026) == list(map(date.fromisoformat, CALENDAR["2026"]))


@pytest.mark.parametrize("bad", [None, "2026-01-28", "2026-01-25", "2025-12-31"])
def test_reject_truncated_repeated_nonadjacent_and_wrong_year_events(monkeypatch, bad):
    events = _events()
    if bad is None:
        events.pop()
    else:
        events[0]["dataEvento"] = bad
    monkeypatch.setattr(focus, "fetch_json", lambda *_: {"conteudo": events})
    with pytest.raises(ValueError, match="Agenda"):
        focus.agenda(None, 2026)


@pytest.fixture
def sources(monkeypatch):
    monkeypatch.setattr(focus, "START_YEAR", 2025)
    # Janeiro tem duas pesquisas. A primeira é anterior à decisão do dia 29.
    surveys = [
        date(2025, m, d)
        for m, d in enumerate([24, 24, 24, 24, 26, 24, 24, 25, 24, 24, 24, 24], start=1)
    ] + [date(2025, 1, 31)]
    selic = {
        d: {f"R{i}/{y}": 9.0 for i in range(1, 9) for y in (2025, 2026)}
        for d in surveys
    }
    prices = {
        d: {focus.month(d, i).isoformat(): 0.25 for i in range(1, 13)} for d in surveys
    }
    history = [
        {
            "DataReuniaoCopom": stamp,
            "DataInicioVigencia": (
                date.fromisoformat(stamp) + timedelta(days=1)
            ).isoformat(),
            "MetaSelic": 5 + i,
            "ReuniaoExtraordinaria": False,
        }
        for i, stamp in enumerate(["2024-12-11", *CALENDAR["2025"]])
    ]
    schedules = {
        int(y): list(map(date.fromisoformat, days)) for y, days in CALENDAR.items()
    }
    return selic, prices, history, schedules, date(2025, 12, 31)


def test_last_common_vintage_and_no_realized_future_rates(sources):
    data = focus.build_inputs(*sources)
    assert len(data["rows"]) == 12
    january = data["rows"][0]
    assert january["survey_date"] == "2025-01-31"
    assert january["initial_target"] == 6
    assert "R1/2025" not in january["selic"]
    assert january["selic"]["R2/2025"] == 9
    assert focus.project(january, data["calendar"])["estimated_calendar"] is True


def test_collect_uses_history_and_both_years_in_december(monkeypatch, sources):
    selic, ipca, history, schedules, as_of = sources
    monkeypatch.setattr(focus, "fetch_expectations", lambda *_: (selic, ipca))
    monkeypatch.setattr(focus, "fetch_json", lambda *_: {"conteudo": history})
    monkeypatch.setattr(focus, "agenda", lambda _, y: schedules[y])
    assert focus.collect(as_of) == focus.build_inputs(*sources)


def test_incomplete_latest_projection_cannot_borrow_previous_survey(sources):
    selic, ipca, history, schedules, as_of = sources
    del selic[date(2025, 1, 31)]["R2/2025"]
    with pytest.raises(ValueError, match="Janela incompleta"):
        focus.build_inputs(*sources)
    del ipca[date(2025, 1, 31)]
    # Agora a data comum é 24/01 e a primeira decisão ainda não aconteceu.
    with pytest.raises(ValueError, match="inicial indisponível"):
        focus.build_inputs(selic, ipca, history[1:], schedules, as_of)


def test_reject_mismatched_survey_dates_and_conflicting_history(sources):
    selic, ipca, history, schedules, as_of = sources
    with pytest.raises(ValueError):
        focus.build_inputs(selic, {**ipca, as_of: {}}, history, schedules, as_of)
    with pytest.raises(ValueError):
        focus.build_inputs(selic, ipca, history, schedules, as_of + timedelta(days=16))
    with pytest.raises(ValueError):
        focus.build_inputs(selic, ipca, history + [history[0]], schedules, as_of)
    schedules[2025][0] = date(2025, 1, 30)
    with pytest.raises(ValueError, match="divergem"):
        focus.build_inputs(*sources)


def test_validate_calendar_base_month_sequence_and_utc(sources):
    base = {**focus.build_inputs(*sources), "collected_at": "2025-12-31T12:00:00Z"}
    for invalid in (
        {"base": 1},
        {"base": False},
        {"collected_at": "2025-12-31T12:00:00"},
        {"calendar": {}},
        {"collected_at": "2025-12-01T12:00:00Z"},
        {"rows": base["rows"][1:]},
        {"calendar": {**base["calendar"], "2026": CALENDAR["2026"][:-1]}},
    ):
        with pytest.raises(ValueError):
            focus.validate({**base, **invalid})


def test_publish_only_changes_and_preserve_valid_data_on_regression(tmp_path, sources):
    inputs = focus.build_inputs(*sources)
    path = tmp_path / focus.TARGET
    assert focus.publish(tmp_path, inputs)
    original = path.read_bytes()
    assert not focus.publish(tmp_path, deepcopy(inputs))
    regressed = deepcopy(inputs)
    regressed["rows"][-1]["survey_date"] = "2025-12-23"
    with pytest.raises(ValueError):
        focus.publish(tmp_path, regressed)
    with pytest.raises(ValueError):
        focus.publish(tmp_path, {**inputs, "rows": inputs["rows"][:-1]})
    assert path.read_bytes() == original
    inputs["rows"][-1]["ipca"]["2026-01-01"] = 0
    assert focus.publish(tmp_path, inputs)
    assert path.read_bytes() != original
    result = focus.load_focus(tmp_path)
    assert result["rows"][-1]["ipca"] == pytest.approx(100 * (1.0025**11 - 1))
