"""IFData prudencial. Os índices são publicados pelo BCB, nunca estimados a partir dos saldos."""

from collections import Counter
from datetime import date, datetime, timedelta, timezone
import hashlib
import json
import math
from pathlib import Path
import re
import tempfile
from urllib.parse import quote, urlencode

import requests
from requests.adapters import HTTPAdapter
from urllib3.util import Retry

TARGET = Path("data/ifdata/ifdata.json")
PORTAL = "https://www3.bcb.gov.br/ifdata/"
ODATA = "https://olinda.bcb.gov.br/olinda/servico/IFDATA/versao/v1/odata/"
PAGE = 10_000
FIELDS = {
    "79664": ("basel", "Índice de Basileia"),
    "79659": ("cet1", "Índice de Capital Principal"),
    "79660": ("tier1", "Índice de Capital Nível I"),
    "79649": ("pr", "Patrimônio de Referência para Comparação com o RWA"),
    "79665": ("rwa", "Ativos Ponderados pelo Risco (RWA)"),
    "140220": ("assets", "Ativo Total"),
    "140246": ("equity", "Patrimônio Líquido"),
    "141873": ("loans", "Carteira de Crédito"),
    "141870": ("profit", "Lucro Líquido"),
}
REPORTS = {
    "5": ("79659", "79660", "79664", "79649", "79665"),
    "1": ("140220", "140246", "141873", "141870", "79664", "79649"),
}
COLUMNS = ["date", "code", "name", "kind", *(field for field, _ in FIELDS.values()), "caveat"]
KINDS = {"C": "group", "I": "independent"}
CODE = re.compile(r"(?:C[0-9]{7}|[0-9]{8})")
# Casos observados sem correspondência entre o relatório e o cadastro daquele trimestre.
# Não identificar pelo nome de outro período, nem inferir o tipo a partir do código.
UNMATCHED = {
    "202103": {"C0085692"}, "202106": {"03618104"}, "202209": {"08652872", "04899135"},
}
NO_CAPITAL = {
    "202012": {"37229413", "1000081854"}, "202103": {"37229413", "1000085173"},
    "202109": {"43167610"}, "202203": {"43167610", "44431743"}, "202206": {"44431743"},
}


def quarters(today: date) -> list[str]:
    """Trimestres cujo prazo regular do BCB já venceu."""
    result = []
    for year in range(2015, today.year + 1):
        for month in (3, 6, 9, 12):
            next_month = date(year + (month == 12), month % 12 + 1, 1)
            due = next_month + timedelta(days=89 if month == 12 else 59)
            if due <= today:
                result.append(f"{year}{month:02d}")
    return result


def _get(session, url):
    with session.get(url, timeout=(10, 60), allow_redirects=False, stream=True) as response:
        if response.status_code != 200:
            raise ValueError(f"IFData retornou HTTP {response.status_code}")
        content = bytearray()
        for part in response.iter_content(65536):
            content.extend(part)
            if len(content) > 8 * 1024 * 1024:
                raise ValueError("Resposta do IFData excede 8 MiB")
    return json.loads(content)


def report(session, quarter: str, report_id: str) -> list[dict]:
    endpoint = f"IfDataValores(AnoMes={quarter},TipoInstituicao=1,Relatorio=%27{report_id}%27)"
    result: list[dict] = []
    for _ in range(20):
        params = {
            "$format": "json", "$select": "CodInst,AnoMes,TipoInstituicao,NumeroRelatorio,Conta,NomeColuna,Saldo",
            "$filter": " or ".join(f"Conta eq '{code}'" for code in REPORTS[report_id]),
            "$orderby": "CodInst,Conta", "$top": str(PAGE),
        }
        if result:
            params["$skip"] = str(len(result))
        url = ODATA + endpoint + "?" + urlencode(params, quote_via=quote, safe="$,")
        page = _get(session, url)
        rows = page["value"]
        if not isinstance(rows, list) or len(rows) > PAGE or (not rows and page.get("@odata.nextLink")):
            raise ValueError("Página inválida do IFData")
        result.extend(rows)
        if len(rows) < PAGE and not page.get("@odata.nextLink"):
            return result
    raise ValueError("Paginação do IFData não terminou")


def registry_url(q: str) -> str:
    folder = "ifdata_2025_2030//" if q >= "202503" else "ifdata/"
    kind = "1009" if q >= "202309" else "1004"
    return PORTAL + f"rest/arquivos?nomeArquivo={folder}{q}/cadastro{q}_{kind}.json"


def _accounts(records, q, report_id):
    grouped: dict[str, dict] = {}
    for r in records:
        code, account = r["CodInst"], r["Conta"]
        if (r["AnoMes"] != q or r["TipoInstituicao"] != 1 or r["NumeroRelatorio"] != report_id
                or not CODE.fullmatch(code) or account not in REPORTS[report_id]):
            raise ValueError(f"Recorte incorreto do IFData em {q}")
        key, label = FIELDS[account]
        # O BCB altera as letras das fórmulas entre versões.
        if re.split(r"\s+\([a-z]\)", r["NomeColuna"].strip(), maxsplit=1)[0].strip() != label:
            raise ValueError(f"Definição inesperada da conta {account} em {q}")
        amount = r["Saldo"]
        if amount is not None and (type(amount) not in (int, float) or not math.isfinite(amount)):
            raise ValueError(f"Saldo inválido em {q}")
        entries = grouped.setdefault(code, {})
        # Em 09/2025 a API repetiu cada linha três vezes, inclusive entre páginas.
        if key in entries and entries[key] != r:
            raise ValueError(f"Duplicata divergente em {q}, {code}, {account}")
        entries[key] = r
    if not grouped or any(len(entries) != len(REPORTS[report_id]) for entries in grouped.values()):
        raise ValueError(f"Relatório {report_id} incompleto em {q}")
    return {code: {k: row["Saldo"] for k, row in entries.items()} for code, entries in grouped.items()}


def _register(entries, q):
    result = {}
    for r in entries:
        key = r["c0"]
        if (not key.isdecimal() or key in result or r["c1"] != q or not r["c2"].strip()
                or (r["c4"], r["c5"]) not in {("C", "Conglomerado"), ("I", "Instituição independente")}):
            raise ValueError(f"Cadastro prudencial inválido em {q}")
        result[key] = r
    return result


def _join_key(code, q):
    if not code.startswith("C"):
        return str(int(code))
    # Os conglomerados de pagamento na transição de 2022–23 usavam a chave curta.
    if "202212" <= q <= "202306" and code in {"C0052058", "C0052182", "C0052285"}:
        return str(int(code[1:]))
    return str(1_000_000_000 + int(code[1:]))


def normalize(q: str, registry, capital, summary=None) -> list[list]:
    entities = _register(registry, q)
    values = _accounts(capital, q, "5")
    balances = _accounts(summary, q, "1") if q >= "202503" else {}
    if q >= "202503" and values.keys() != balances.keys():
        raise ValueError(f"Entidades divergentes nos relatórios do IFData em {q}")
    rows = []
    for code, fields in sorted(values.items()):
        reg = entities.pop(_join_key(code, q), None)
        if reg is None:
            if code in UNMATCHED.get(q, set()):
                continue
            raise ValueError(f"Entidade {code} sem cadastro em {q}")
        notes = []
        if fields["rwa"] and fields["pr"] is not None and fields["basel"] is not None:
            if not math.isclose(fields["pr"] / fields["rwa"], fields["basel"], abs_tol=1e-8):
                notes.append("O índice de Basileia publicado difere da divisão entre PR e RWA.")
        if balances:
            balance = balances[code]
            if any(fields[key] != balance[key] for key in ("pr", "basel")):
                notes.append("Há divergência com o Resumo. Para o capital, vale o relatório de Informações de Capital.")
            fields.update({k: balance[k] for k in ("assets", "equity", "loans", "profit")})
        row = [f"{q[:4]}-{q[4:]}-01", code, reg["c2"].strip(), KINDS[reg["c4"]]]
        for key, _ in FIELDS.values():
            value = fields.get(key)
            if value is not None:
                value = round(value * 100, 12) if key in ("basel", "cet1", "tier1") else round(value, 2)
            row.append(value)
        rows.append([*row, " ".join(notes)])
    if entities.keys() - NO_CAPITAL.get(q, set()):
        raise ValueError(f"Cadastro com entidades sem relatório em {q}")
    if not rows or not any(row[4] is not None for row in rows):
        raise ValueError(f"Trimestre sem índices de capital em {q}")
    return rows


def _digest(rows):
    encoded = json.dumps(rows, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()
    return hashlib.sha256(encoded).hexdigest()


def package(rows, collected_at):
    return {"schema_version": 1, "source_url": PORTAL, "collected_at": collected_at,
            "columns": COLUMNS, "rows_sha256": _digest(rows), "rows": rows}


def validate(data):
    if (data["schema_version"] != 1 or data["columns"] != COLUMNS or data["source_url"] != PORTAL
            or datetime.fromisoformat(data["collected_at"]).tzinfo is None):
        raise ValueError("Metadados inválidos do IFData")
    rows = data["rows"]
    counts: Counter[str] = Counter()
    prev = ("", "")
    for row in rows:
        d, code, name, kind = row[:4]
        if (len(row) != len(COLUMNS) or not re.fullmatch(r"20[0-9]{2}-(03|06|09|12)-01", d)
                or (d, code) <= prev or not CODE.fullmatch(code) or kind not in KINDS.values()
                or not isinstance(name, str) or not name.strip() or not isinstance(row[-1], str)):
            raise ValueError("Identificação inválida ou duplicada no IFData")
        if any(x is not None and (type(x) not in (float, int) or not math.isfinite(x)) for x in row[4:-1]):
            raise ValueError("Valor inválido no IFData")
        if d < "2025-03-01" and any(x is not None for x in row[9:-1]):
            raise ValueError("Mistura de planos contábeis no IFData")
        prev = d, code
        counts[d] += 1
    if not counts or _digest(rows) != data["rows_sha256"]:
        raise ValueError("Falha de integridade no IFData")
    months = [int(d[:4]) * 12 + int(d[5:7]) for d in counts]
    if any(b != a + 3 for a, b in zip(months, months[1:])):
        raise ValueError("Trimestre ausente na base do IFData")


def load_ifdata(root):
    data = json.loads((root / TARGET).read_bytes())
    validate(data)
    return data


def collect(session, today, previous=None, full=False):
    reports = _get(session, ODATA + "ListaDeRelatorio()?$format=json")["value"]
    titles = {r["NumeroRelatorio"]: r["NomeRelatorio"] for r in reports}
    if titles.get("5") != "Informações de Capital" or titles.get("1") != "Resumo":
        raise ValueError("Catálogo de relatórios do IFData mudou")
    periods = quarters(today)
    # Reprocessar o último ano e o trimestre anterior. Coleta integral pelo menos em abril.
    old = previous["rows"] if previous else []
    if old and not full and today.month != 4:
        latest = old[-1][0].replace("-", "")[:6]
        if latest not in periods:
            raise ValueError("Data de coleta anterior à base já publicada")
        periods = periods[max(0, periods.index(latest) - 4):]
    rows = [r for r in old if r[0].replace("-", "")[:6] < periods[0]]
    for q in periods:
        registry = _get(session, registry_url(q))
        cap = report(session, q, "5")
        summary = report(session, q, "1") if q >= "202503" else None
        rows.extend(normalize(q, registry, cap, summary))
    return package(rows, datetime.now(timezone.utc).isoformat(timespec="seconds"))


def publish(root, data):
    validate(data)
    target = root / TARGET
    if target.exists():
        old = load_ifdata(root)
        if old["rows_sha256"] == data["rows_sha256"]:
            return False
        if old["rows"][-1][0] > data["rows"][-1][0] or old["rows"][0][0] < data["rows"][0][0]:
            raise ValueError("Perda de cobertura do IFData")
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=target.parent, mode="w", encoding="utf-8", delete=False) as f:
        # Uma linha por entidade e data-base reduz o diff das revisões.
        dump = lambda value: json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        f.write(dump({k: v for k, v in data.items() if k != "rows"})[:-1] + ',"rows":[\n')
        f.write(",\n".join(map(dump, data["rows"])) + "\n]}\n")
    Path(f.name).replace(target)
    return True


def update(root, today, full=False):
    previous = load_ifdata(root) if (root / TARGET).exists() else None
    with requests.Session() as session:
        session.mount("https://", HTTPAdapter(max_retries=Retry(
            total=3, backoff_factor=1, status_forcelist=(408, 429, 500, 502, 503, 504))))
        data = collect(session, today, previous, full)
    return publish(root, data)
