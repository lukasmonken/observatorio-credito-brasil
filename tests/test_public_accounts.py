"""Planilha sintética com as tabelas 1.1, 1.2 e 1.2-A. Sem acesso à rede."""

from copy import deepcopy
from datetime import date
from io import BytesIO
import json

import openpyxl
import pytest

from observatorio import public_accounts as pa
from observatorio import treasury
from scripts import update_treasury

UPDATED = "2026-11-27T13:50:37.962531"
URL = treasury.DOWNLOAD + "seriehistoricaout26.xlsx"
LINES = [
    ["1. RECEITA TOTAL 1/", 100, 130], ["1.1 -  Receita Administrada pela RFB", 72, 96], ["1.1.01 Imposto sobre a Importação", 30, 40],
    ["1.1.02 IPI", 42, 56], ["1.2 - Incentivos Fiscais", -2, 1], ["1.3 - Arrecadação Líquida para o RGPS", 20, 23],
    ["1.4 - Receitas Não Administradas pela RFB", 10, 10], ["2. TRANSF. POR REPARTIÇÃO DE RECEITA 2/", 15, 20], ["3. RECEITA LÍQUIDA  (1-2)", 85, 110],
    ["4. DESPESA TOTAL", 100, 90], ["4.1 Benefícios Previdenciários ", 40, 25], ["4.1.1 d/q Sent. Judiciais", 4, 5], ["4.2 Pessoal e Encargos Sociais", 20, 30],
    ["4.3 Outras Despesas Obrigatórias", -1, 10], ["4.4 Despesas do Poder Executivo Sujeitas à Programação Financeira", 41, 25],
    ["5. RESULTADO PRIMÁRIO GOVERNO CENTRAL - ACIMA DA LINHA (3 - 4)", -15, 20], ["9. JUROS NOMINAIS 5/", -7, None],
    ["10. RESULTADO NOMINAL DO GOVERNO CENTRAL (8 + 9)", -22, None],
]


def spreadsheet(nominal=None, real=None):
    """Janeiro corrigido por 1,5. `nominal` e `real` trocam células das tabelas 1.2 e 1.2-A."""
    workbook = openpyxl.Workbook()
    workbook.remove(workbook.active)
    summary = [row for row in LINES if row[0][0] not in "9" and not row[0].startswith("10.")]
    corrected = [[name, first * 1.5, second] for name, first, second in LINES]
    for name, title, unit, rows, changes in (
        ("1.1", "Tabela 1.1. Resultado Primário do Governo Central - Brasil - Mensal - Resumida", "R$ Milhões - Valores Correntes ", summary, None),
        ("1.2", "Tabela 1.2. Resultado Primário do Governo Central - Brasil - Mensal", "R$ Milhões - Valores Correntes", LINES, nominal),
        ("1.2-A", "Tabela 1.2-A Resultado Primário do Governo Central - Brasil - Mensal", "R$ Milhões - Valores de Fev/1997 - IPCA", corrected, real)):
        sheet = workbook.create_sheet(name)
        sheet["A2"], sheet["A3"] = title, unit
        sheet.append([])
        sheet.append(["Discriminação", date(1997, 1, 1), date(1997, 2, 1), None])
        for row in rows:
            sheet.append(row)
        if name != "1.1":
            sheet.append(["Memorando"])
            sheet.append(["1. RECEITA TOTAL", 1, 1])
        for address, value in (changes or {}).items():
            sheet[address] = value
    output = BytesIO()
    workbook.save(output)
    return output.getvalue()


def built(**changes):
    content = spreadsheet(**changes)
    return pa.build(content, treasury.build(content, URL, UPDATED))


def test_codes_names_and_official_correction():
    data = built()
    accounts = {a["code"]: a for a in data["accounts"]}
    assert data["dates"] == ["1997-01-01", "1997-02-01"] and data["factors"] == [1.5, 1]
    assert accounts["1.1.1"] == {"code": "1.1.1", "name": "Imposto sobre a Importação", "values": [30, 40]}
    assert accounts["3"]["name"] == "RECEITA LÍQUIDA" and accounts["1"]["name"] == "RECEITA TOTAL"
    # Um "dos quais" fica com o valor da fonte e não precisa somar a conta.
    assert accounts["4.1.1"] == {"code": "4.1.1", "name": "Sent. Judiciais", "values": [4, 5]}
    assert accounts["10"]["values"] == [-22, None]


@pytest.mark.parametrize("changes, message", [
    ({"nominal": {"A2": "Tabela anual"}}, "Título"),
    ({"real": {"A3": "R$ Milhões - Valores de jan/1997 - IPCA"}}, "unidade"),
    ({"nominal": {"A8": "1.1 - Repetida"}}, "repetida"),
    ({"nominal": {"B8": "texto"}}, "Valor inválido"),
    ({"real": {"B8": 99}}, "Correção pelo IPCA divergente"),
    ({"nominal": {"B8": 31}, "real": {"B8": 46.5}}, "Partes não somam a conta 1.1"),
    ({"nominal": {"B10": -3, "B11": 21}, "real": {"B10": -4.5, "B11": 31.5}}, "diferente entre as tabelas"),
    ({"nominal": {"C22": None}, "real": {"C22": None}}, None),
    ({"nominal": {"C9": None}, "real": {"C9": None}}, "Valor inválido na conta 1.1.2"),
])
def test_changed_spreadsheet_is_refused(changes, message):
    if message is None:
        assert built(**changes)
        return
    with pytest.raises(ValueError, match=message):
        built(**changes)


def test_missing_table_is_refused():
    workbook = openpyxl.load_workbook(BytesIO(spreadsheet()))
    del workbook["1.2-A"]
    with pytest.raises(ValueError, match="ausentes"):
        pa.parse(workbook)


@pytest.mark.parametrize("change", [
    lambda d: d["factors"].__setitem__(-1, 1.1),
    lambda d: d["dates"].__setitem__(1, "1997-03-01"),
    lambda d: d["accounts"].pop(0),
    lambda d: d["accounts"].append(d["accounts"][0]),
    lambda d: d["accounts"][0]["values"].__setitem__(0, None),
    lambda d: d.__setitem__("sha256", "x"),
    lambda d: d.__setitem__("source_url", "https://example.com"),
])
def test_corrupted_base_is_refused(change):
    data = deepcopy(built())
    change(data)
    with pytest.raises((ValueError, KeyError)):
        pa.validate(data)


def test_publish_is_atomic_and_refuses_regression(tmp_path):
    data = built()
    assert pa.publish(tmp_path, data) and pa.load_public_accounts(tmp_path) == data
    before = (tmp_path / pa.FILE).read_bytes()
    assert not pa.publish(tmp_path, {**data, "collected_at": "2026-12-20T00:00:00+00:00"})
    with pytest.raises(ValueError, match="regrediu"):
        pa.publish(tmp_path, {**data, "source_updated_at": "2026-10-27T13:50:37"})
    assert (tmp_path / pa.FILE).read_bytes() == before and not list(tmp_path.rglob("*.tmp"))


def test_problem_in_the_detail_keeps_the_summary(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(update_treasury, "ROOT", tmp_path)
    monkeypatch.setattr(treasury, "fetch", lambda: (spreadsheet(), URL, UPDATED))
    assert update_treasury.main() == 0
    detail = (tmp_path / pa.FILE).read_bytes()
    monkeypatch.setattr(treasury, "fetch", lambda: (spreadsheet(real={"B8": 99}), URL, UPDATED))
    assert update_treasury.main() == 1
    assert "Coleta preservada" in capsys.readouterr().err
    assert (tmp_path / pa.FILE).read_bytes() == detail
    assert len(json.loads((tmp_path / treasury.TARGET).read_text(encoding="utf-8"))["rows"]) == 2
