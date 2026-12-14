"""Planilhas sintéticas do RTN. Não há acesso à rede nem dependência da publicação."""

from copy import deepcopy
from datetime import date
from hashlib import sha256
from io import BytesIO
import json
from unittest.mock import MagicMock

import openpyxl
import pytest

from observatorio import treasury as rtn


def spreadsheet(changes=None):
    workbook = openpyxl.Workbook()
    sheet = workbook.active
    sheet.title = "1.1"
    sheet["A2"] = (
        "Tabela 1.1. Resultado Primário do Governo Central - Brasil - Mensal - Resumida"
    )
    sheet["A3"] = "R$ Milhões - Valores Correntes "
    sheet.append([])
    sheet.append(["Discriminação", date(1997, 1, 1), date(1997, 2, 1), None])
    # Linhas deslocadas, rodapés, sinal dos incentivos e rubricas de outro nível.
    for fields in [
        ["1. RECEITA TOTAL 1/", 100, 130],
        ["1.1 -  Receita Administrada pela RFB", 72, 96],
        ["1.1.01 Imposto sobre a Importação", 12, 11],
        ["1.2 - Incentivos Fiscais", -2, 1],
        ["1.3 - Arrecadação Líquida para o RGPS", 20, 23],
        ["1.4 - Receitas Não Administradas pela RFB", 10, 10],
        ["2. TRANSF. POR REPARTIÇÃO DE RECEITA 2/", 15, 20],
        ["3. RECEITA LÍQUIDA  (1-2)", 85, 110],
        ["4. DESPESA TOTAL", 100, 90],
        ["4.1 Benefícios Previdenciários ", 40, 25],
        ["4.2 Pessoal e Encargos Sociais", 20, 30],
        ["4.3 Outras Despesas Obrigatórias", -1, 10],
        ["4.4 Despesas do Poder Executivo Sujeitas à Programação Financeira", 41, 25],
        ["4.4.2 Despesas Discricionárias", 12, 12],
        ["5. RESULTADO PRIMÁRIO GOVERNO CENTRAL - ACIMA DA LINHA (3 - 4)", -15, 20],
        ["8. RESULTADO PRIMÁRIO DO GOVERNO CENTRAL - ABAIXO DA LINHA", -17, 22],
    ]:
        sheet.append(fields)
    for address, value in (changes or {}).items():
        sheet[address] = value
    output = BytesIO()
    workbook.save(output)
    workbook.close()
    return output.getvalue()


@pytest.fixture
def payload():
    content = spreadsheet()
    return {
        "source_url": rtn.SOURCE_URL,
        "file_url": rtn.DOWNLOAD + "seriehistoricaout26.xlsx",
        "source_updated_at": "2026-11-27T13:50:37.962531",
        "collected_at": "2026-12-14T18:00:00+00:00",
        "sha256": sha256(content).hexdigest(),
        "rows": rtn.parse_xlsx(content),
    }


def test_official_cash_flows_in_millions_keep_signed_components(payload):
    first, second = payload["rows"]
    assert first["date"] == "1997-01-01"
    assert first["net"] == 85
    assert first["mandatory"] == -1
    assert first["programmed"] == 41
    assert first["primary"] == -15
    assert second["primary"] == 20
    assert (first["incentives"], second["incentives"]) == (-2, 1)
    assert rtn.validate(payload) == payload


@pytest.mark.parametrize(
    "changes, message",
    [
        ({"A2": "Tabela anual"}, "Título"),
        ({"A3": "R$ Milhões - Valores Constantes"}, "Unidade"),
        ({"A7": "1.1 - outro conceito"}, "rubricas ausentes"),
        ({"A22": "1. RECEITA TOTAL"}, "duplicada"),
        ({"B5": None}, "Cabeçalho"),
        ({"C5": date(1997, 1, 1)}, "Calendário"),
        ({"C5": date(1997, 3, 1)}, "Calendário"),
        ({"C5": date(1997, 2, 2)}, "Calendário"),
        ({"C9": None}, "incompleto"),
        ({"B9": None}, "Valor inválido"),
        ({"B9": False}, "Valor inválido"),
        ({"B9": "-2"}, "Valor inválido"),
        ({"B9": 2}, "gross"),
        ({"B13": 95}, "net"),
        ({"B14": 41}, "expense"),
        ({"B20": 15}, "primary"),
    ],
)
def test_rejects_wrong_or_incomplete_monthly_sheets(changes, message):
    with pytest.raises(ValueError, match=message):
        rtn.parse_xlsx(spreadsheet(changes))


def test_rejects_html_or_oversized_files(monkeypatch):
    with pytest.raises(ValueError, match="XLSX"):
        rtn.parse_xlsx(b"<html>erro</html>")
    monkeypatch.setattr(rtn, "MAX_FILE", 10)
    with pytest.raises(ValueError, match="limite"):
        rtn.parse_xlsx(spreadsheet())


def response(content, status=200):
    request = MagicMock()
    result = request.__enter__.return_value
    result.status_code = status
    result.iter_content.return_value = [content[:3], content[3:]]
    return request


def ckan_mock(monkeypatch, file_url, content):
    metadata = {
        "success": True,
        "result": {
            "id": rtn.PACKAGE,
            "resources": [
                {"id": "metadados"},
                {
                    "id": rtn.RESOURCE,
                    "url": file_url,
                    "format": "XLSX",
                    "state": "active",
                    "last_modified": "2026-11-27T13:50:37.962531",
                },
            ],
        },
    }
    client = MagicMock()
    client.get.side_effect = [
        response(json.dumps(metadata).encode()),
        response(content),
    ]
    factory = MagicMock()
    factory.return_value.__enter__.return_value = client
    monkeypatch.setattr(rtn.requests, "Session", factory)
    return client


def test_collect_follows_resource_version_without_hardcoding_filename(monkeypatch):
    content = spreadsheet()
    url = rtn.DOWNLOAD + "seriehistoricanov26.xlsx"
    client = ckan_mock(monkeypatch, url, content)
    result = rtn.collect()
    assert result["file_url"] == url
    assert result["sha256"] == sha256(content).hexdigest()
    assert [call.args[0] for call in client.get.call_args_list] == [
        rtn.PACKAGE_URL,
        url,
    ]
    for call in client.get.call_args_list:
        assert call.kwargs["timeout"]
        assert call.kwargs["allow_redirects"] is False


@pytest.mark.parametrize(
    "url",
    [
        "https://example.org/file.xlsx",
        rtn.DOWNLOAD.replace("https:", "http:") + "file.xlsx",
        rtn.DOWNLOAD + "../other.xlsx",
        rtn.DOWNLOAD + "file.xlsx?via=arquivo",
        rtn.DOWNLOAD + "file.csv",
    ],
)
def test_rejects_source_change_before_request(monkeypatch, url):
    client = ckan_mock(monkeypatch, url, b"")
    with pytest.raises(ValueError, match="URL"):
        rtn.collect()
    assert client.get.call_count == 1


def test_download_blocks_redirect_and_large_stream():
    session = MagicMock()
    session.get.side_effect = [response(b"", 302), response(b"12345")]
    with pytest.raises(ValueError, match="Resposta"):
        rtn._download(session, rtn.PACKAGE_URL, 4)
    with pytest.raises(ValueError, match="limite"):
        rtn._download(session, rtn.PACKAGE_URL, 4)


def test_publish_idempotent_and_no_regressions(tmp_path, payload):
    assert rtn.publish(tmp_path, payload)
    later = {**payload, "collected_at": "2026-12-15T00:00:00Z"}
    assert not rtn.publish(tmp_path, later)
    assert rtn.load_treasury(tmp_path) == payload
    for changes in [
        {"rows": payload["rows"][:1]},
        {"source_updated_at": "2025-01-01T00:00:00"},
    ]:
        with pytest.raises(ValueError, match="regrediu"):
            rtn.publish(tmp_path, {**payload, **changes})
        assert rtn.load_treasury(tmp_path) == payload
    revision = deepcopy(later)
    revision["rows"][0].update(
        {"gross": 102, "incentives": 0, "net": 87, "primary": -13}
    )
    revision["sha256"] = "0" * 64
    assert rtn.publish(tmp_path, revision)
    assert rtn.load_treasury(tmp_path) == revision


def test_load_validates_stored_rows_and_provenance(tmp_path, payload):
    rtn.publish(tmp_path, payload)
    for key, value in [
        ("source_url", "https://example.org"),
        ("sha256", "bad"),
        ("collected_at", "2026-01-01T00:00:00"),
        ("rows", []),
    ]:
        (tmp_path / rtn.TARGET).write_text(json.dumps({**payload, key: value}))
        with pytest.raises(ValueError):
            rtn.load_treasury(tmp_path)
    payload["rows"][0]["primary"] = float("nan")
    (tmp_path / rtn.TARGET).write_text(json.dumps(payload))
    with pytest.raises(ValueError, match="Valor inválido"):
        rtn.load_treasury(tmp_path)
