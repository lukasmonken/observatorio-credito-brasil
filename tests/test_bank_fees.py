import copy
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from observatorio import bank_fees as fees
from observatorio.focus_client import ServiceUnavailable
from scripts import update_bank_fees as update

NOW = datetime(2026, 12, 28, tzinfo=UTC)


@pytest.fixture(scope="module")
def published():
    return fees.load_bank_fees(Path(__file__).resolve().parents[1])


def test_published_file(published):
    assert len(published["banks"]) >= 150 and {"1501", "1210", "1601"} <= published["services"].keys()
    assert {"00000000", "00360305", "60701190"} <= published["banks"].keys()


def source(failing=(), change=None):
    """100 bancos e uma financeira, no formato da fonte."""
    def answer(_, url):
        if "ListaInstituicoes" in url:
            names = [{"Cnpj": f"{n:08d}", "Nome": f"BANCO  {n} S.A."} for n in range(100)] if "%2703%27" in url else [{"Cnpj": "00000999", "Nome": "FINANCEIRA"}]
            return {"value": names}
        cnpj = url.split("@CNPJ=%27")[1][:8]
        if cnpj in failing:
            raise ServiceUnavailable("fora")
        rows = [{"CodigoServico": code, "Servico": f"Serviço  {code}", "DataVigencia": "2026-01-01", "ValorMaximo": 10.0 + int(cnpj) % 7, "TipoValor": "Real"} for code in ("1210", "1315", "1501")]
        rows.append({"CodigoServico": "1401", "Servico": "x", "DataVigencia": "2026-01-01", "ValorMaximo": 9.0, "TipoValor": "Percentual"})
        if change:
            change(cnpj, rows)
        return {"value": rows}
    return answer


def test_collect_keeps_values_of_silent_institutions(monkeypatch):
    monkeypatch.setattr(fees, "fetch_json", source())
    first = fees.collect(None, now=NOW)
    assert first["banks"]["00000001"] == ["BANCO 1 S.A.", "bank"] and first["banks"]["00000999"][1] == "finance"
    assert "1401" not in first["fees"] and len(first["fees"]["1501"]) == 101
    monkeypatch.setattr(fees, "fetch_json", source(failing=("00000003",), change=lambda c, rows: rows[0].update(ValorMaximo=99.0)))
    second = fees.collect(None, first, NOW)
    values = {cnpj: value for cnpj, value, _ in second["fees"]["1210"]}
    assert values["00000003"] == 13.0 and values["00000004"] == 99.0
    monkeypatch.setattr(fees, "fetch_json", source(failing=[f"{n:08d}" for n in range(6)]))
    with pytest.raises(ServiceUnavailable, match="6 de 101"):
        fees.collect(None, first, NOW)


def test_publish_renews_the_date_every_week(tmp_path, published):
    assert fees.publish(tmp_path, published)
    later = lambda days: {**published, "collected_at": (datetime.fromisoformat(published["collected_at"]) + timedelta(days=days)).isoformat()}  # noqa: E731
    assert not fees.publish(tmp_path, later(2))
    assert fees.publish(tmp_path, later(7))
    small = copy.deepcopy(later(14))
    small["fees"] = {code: rows[:len(rows) // 2] or rows for code, rows in small["fees"].items()}
    used = {row[0] for rows in small["fees"].values() for row in rows}
    small["banks"] = {k: v for k, v in small["banks"].items() if k in used}
    with pytest.raises(ValueError, match="menos tarifas|Cobertura"):
        fees.publish(tmp_path, small)


@pytest.mark.parametrize("change", [
    lambda d: d["fees"]["1501"][0].__setitem__(1, -1), lambda d: d["fees"]["1501"].append(d["fees"]["1501"][0]),
    lambda d: d["fees"].pop("1210"), lambda d: d["fees"]["1501"][0].__setitem__(2, "ontem"), lambda d: d["banks"].popitem(),
])
def test_rejects_invalid_content(published, change):
    data = copy.deepcopy(published)
    change(data)
    with pytest.raises(ValueError):
        fees.validate(data)


@pytest.mark.parametrize("error,code", [(ServiceUnavailable("fora"), 75), (ValueError("ruim"), 1)])
def test_failure_preserves_published_file(tmp_path, monkeypatch, capsys, error, code):
    def fail(*_):
        raise error

    monkeypatch.setattr(update, "ROOT", tmp_path)
    monkeypatch.setattr(update, "collect", fail)
    assert update.main() == code
    assert "Coleta preservada" in capsys.readouterr().err
