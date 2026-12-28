"""RTN da STN, tabela 1.1 mensal do Governo Central a preços correntes."""

from datetime import date, datetime, timedelta, timezone
from contextlib import contextmanager
from hashlib import sha256
from io import BytesIO
import json
import math
from pathlib import Path
import re
from tempfile import NamedTemporaryFile
from zipfile import BadZipFile, ZipFile

import openpyxl
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

CKAN = "https://www.tesourotransparente.gov.br/ckan"
PACKAGE = "ab56485b-9c40-4efb-8563-9ce3e1973c4b"
RESOURCE = "527ccdb1-3059-42f3-bf23-b5e3ab4c6dc6"
SOURCE_URL = f"{CKAN}/dataset/resultado-do-tesouro-nacional"
PACKAGE_URL = f"{CKAN}/api/3/action/package_show?id={PACKAGE}"
DOWNLOAD = f"{CKAN}/dataset/{PACKAGE}/resource/{RESOURCE}/download/"
TARGET = Path("data/treasury/central.json")
MAX_FILE = 16 * 1024 * 1024

# Os números e conceitos identificam as rubricas mesmo quando a STN insere linhas.
LABELS = {
    "gross": "1. RECEITA TOTAL",
    "transfers": "2. TRANSF. POR REPARTIÇÃO DE RECEITA",
    "net": "3. RECEITA LÍQUIDA (1-2)",
    "expense": "4. DESPESA TOTAL",
    "primary": "5. RESULTADO PRIMÁRIO GOVERNO CENTRAL - ACIMA DA LINHA (3 - 4)",
    "tax": "1.1 - Receita Administrada pela RFB",
    "incentives": "1.2 - Incentivos Fiscais",
    "pensions": "1.3 - Arrecadação Líquida para o RGPS",
    "other_revenue": "1.4 - Receitas Não Administradas pela RFB",
    "benefits": "4.1 Benefícios Previdenciários",
    "payroll": "4.2 Pessoal e Encargos Sociais",
    "mandatory": "4.3 Outras Despesas Obrigatórias",
    "programmed": "4.4 Despesas do Poder Executivo Sujeitas à Programação Financeira",
}


def _rows_checked(rows, as_of):
    if not isinstance(rows, list) or not rows:
        raise ValueError("RTN sem meses publicados")
    for index, row in enumerate(rows):
        ref = date(1997 + index // 12, index % 12 + 1, 1)
        if not isinstance(row, dict) or row.keys() != {"date", *LABELS}:
            raise ValueError(f"Rubricas do RTN incompletas em {ref}")
        if row["date"] != ref.isoformat() or ref >= as_of.replace(day=1):
            raise ValueError(
                f"Calendário do RTN descontínuo ou mês não encerrado em {ref}"
            )
        for key in LABELS:
            if type(row[key]) not in (int, float) or not math.isfinite(row[key]):
                raise ValueError(f"Valor inválido no RTN em {ref} ({key})")
        # Incentivos e outras obrigatórias podem ser negativos. Não inverter sinais.
        identities = {
            "gross": row["tax"]
            + row["incentives"]
            + row["pensions"]
            + row["other_revenue"],
            "expense": row["benefits"]
            + row["payroll"]
            + row["mandatory"]
            + row["programmed"],
            "net": row["gross"] - row["transfers"],
            "primary": row["net"] - row["expense"],
        }
        for key, expected in identities.items():
            # R$ 1 de tolerância absoluta sobre valores em milhões de reais.
            if not math.isclose(row[key], expected, abs_tol=1e-6, rel_tol=0):
                raise ValueError(f"Identidade do RTN divergente em {ref} ({key})")
    return rows


def _label(value):
    text = " ".join(str(value).split())
    return re.sub(r" \d+/$", "", text).casefold()


def _sheet_rows(sheet):
    if (
        not sheet.max_row
        or not sheet.max_column
        or sheet.max_row > 1000
        or sheet.max_column > 1200
    ):
        raise ValueError("Dimensões inesperadas da tabela 1.1 do RTN")
    fields = {_label(label): key for key, label in LABELS.items()}
    concepts = {}
    periods = None
    for number, (label, *values) in enumerate(sheet.values, 1):
        if number == 2 and _label(label) != _label(
            "Tabela 1.1. Resultado Primário do Governo Central - Brasil - Mensal - Resumida"
        ):
            raise ValueError("Título inesperado na tabela 1.1 do RTN")
        if number == 3 and _label(label) != _label("R$ Milhões - Valores Correntes"):
            raise ValueError("Unidade ou base de preços incorreta no RTN")
        # As colunas finais vazias podem fazer parte da formatação da planilha.
        while values and values[-1] is None:
            values.pop()
        name = _label(label)
        if name == "discriminação":
            if periods is not None or not all(isinstance(d, date) for d in values):
                raise ValueError("Cabeçalho mensal inválido no RTN")
            periods = [d.strftime("%Y-%m-%d") for d in values]
        if name in fields:
            key = fields[name]
            if key in concepts:
                raise ValueError(f"Rubrica duplicada no RTN ({key})")
            concepts[key] = values
    if not periods or concepts.keys() != LABELS.keys():
        raise ValueError("Cabeçalho ou rubricas ausentes no RTN")
    if any(len(values) != len(periods) for values in concepts.values()):
        raise ValueError("Mês incompleto ou valor sem referência no RTN")
    return [
        {"date": ref, **{key: concepts[key][i] for key in LABELS}}
        for i, ref in enumerate(periods)
    ]


@contextmanager
def open_workbook(content):
    if not openpyxl.DEFUSEDXML:
        raise RuntimeError("A leitura do RTN requer defusedxml habilitado no openpyxl")
    if len(content) > MAX_FILE:
        raise ValueError("XLSX do RTN excede o limite de tamanho")
    try:
        with ZipFile(BytesIO(content)) as archive:
            items = archive.infolist()
            if len(items) > 500 or sum(i.file_size for i in items) > 80 * 1024 * 1024:
                raise ValueError("XLSX do RTN excede o limite descompactado")
        workbook = openpyxl.load_workbook(
            BytesIO(content), read_only=True, data_only=True, keep_links=False
        )
        try:
            yield workbook
        finally:
            workbook.close()
    except BadZipFile as exc:
        raise ValueError("XLSX do RTN inválido") from exc


def parse_xlsx(content):
    with open_workbook(content) as workbook:
        if "1.1" not in workbook.sheetnames:
            raise ValueError("Tabela 1.1 do RTN ausente")
        rows = _sheet_rows(workbook["1.1"])
    return _rows_checked(rows, datetime.now(timezone.utc).date())


def _file_url(url):
    if (
        not isinstance(url, str)
        or not url.startswith(DOWNLOAD)
        or not re.fullmatch(r"[A-Za-z0-9_-]+\.[Xx][Ll][Ss][Xx]", url[len(DOWNLOAD) :])
    ):
        raise ValueError("URL do arquivo fora do recurso oficial do RTN")
    return url


def _timestamp(value):
    if not isinstance(value, str) or "T" not in value:
        raise ValueError("Data de atualização inválida no RTN")
    return datetime.fromisoformat(value)


def validate(data):
    if not isinstance(data, dict) or set(data) != {
        "source_url",
        "file_url",
        "source_updated_at",
        "collected_at",
        "sha256",
        "rows",
    }:
        raise ValueError("Formato inválido da publicação do RTN")
    if (
        data["source_url"] != SOURCE_URL
        or not isinstance(data["sha256"], str)
        or not re.fullmatch(r"[a-f0-9]{64}", data["sha256"])
    ):
        raise ValueError("Origem ou SHA-256 inválido no RTN")
    _file_url(data["file_url"])
    _timestamp(data["source_updated_at"])
    collected = _timestamp(data["collected_at"])
    if collected.utcoffset() != timedelta(0):
        raise ValueError("Data da coleta do RTN deve estar em UTC")
    _rows_checked(data["rows"], collected.date())
    return data


def _download(session, url, limit):
    with session.get(
        url, timeout=(10, 45), stream=True, allow_redirects=False
    ) as response:
        response.raise_for_status()
        if response.status_code != 200:
            raise ValueError("Resposta inesperada do Tesouro Transparente")
        content = bytearray()
        for part in response.iter_content(chunk_size=65536):
            if len(content) + len(part) > limit:
                raise ValueError("Resposta da STN excede o limite de tamanho")
            content.extend(part)
    return bytes(content)


def fetch():
    """Planilha mensal e a data informada pela fonte."""
    retries = Retry(
        total=2, backoff_factor=1, status_forcelist=[429, 500, 502, 503, 504]
    )
    with requests.Session() as session:
        session.mount("https://", HTTPAdapter(max_retries=retries))
        metadata = json.loads(_download(session, PACKAGE_URL, 1024 * 1024))
        package = metadata.get("result") if isinstance(metadata, dict) else None
        if (
            not isinstance(package, dict)
            or metadata.get("success") is not True
            or package.get("id") != PACKAGE
        ):
            raise ValueError("Conjunto de dados do RTN não encontrado")
        matches = [r for r in package.get("resources", []) if r.get("id") == RESOURCE]
        if (
            len(matches) != 1
            or matches[0].get("format") != "XLSX"
            or matches[0].get("state") != "active"
        ):
            raise ValueError("Recurso mensal do RTN indisponível ou ambíguo")
        resource = matches[0]
        url = _file_url(resource.get("url"))
        _timestamp(resource.get("last_modified"))
        content = _download(session, url, MAX_FILE)
    return content, url, resource["last_modified"]


def build(content, url, updated_at):
    return validate(
        {
            "source_url": SOURCE_URL,
            "file_url": url,
            "source_updated_at": updated_at,
            "collected_at": datetime.now(timezone.utc).isoformat(),
            "sha256": sha256(content).hexdigest(),
            "rows": parse_xlsx(content),
        }
    )


def collect():
    return build(*fetch())


def load_treasury(root: Path):
    return validate(json.loads((root / TARGET).read_text(encoding="utf-8")))


def publish(root: Path, data):
    """Aceitar revisões históricas, preservando a cobertura e a última coleta válida."""
    validate(data)
    target = root / TARGET
    if target.exists():
        old = load_treasury(root)
        if len(data["rows"]) < len(old["rows"]) or (
            _timestamp(data["source_updated_at"]) < _timestamp(old["source_updated_at"])
        ):
            raise ValueError(
                "A fonte do RTN regrediu a cobertura ou a versão publicada"
            )
        if {**data, "collected_at": old["collected_at"]} == old:
            return False
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=target.parent, delete=False
    )
    path = Path(tmp.name)
    try:
        with tmp:
            json.dump(data, tmp, ensure_ascii=False, allow_nan=False, indent=2)
            tmp.write("\n")
        path.replace(target)
    finally:
        path.unlink(missing_ok=True)
    return True
