"""Pix no Brasil e nos estados, com os outros meios de pagamento e as contestações por fraude."""

import csv
import io
import json
import math
from datetime import UTC, date, datetime
from pathlib import Path

from observatorio.credit_detail import BRASILIA, _months
from observatorio.monthly import replace
from observatorio.state_gdp import IDS, STATES

FILE = Path("data/extensions/pix.json")
SERVICE = "https://olinda.bcb.gov.br/olinda/servico"
PIX, METHODS = f"{SERVICE}/Pix_DadosAbertos/versao/v1/odata", f"{SERVICE}/MPV_DadosAbertos/versao/v1/odata"
START = date(2020, 11, 1)
# Quantidade em milhares e valor em milhões de reais, como na fonte.
MEANS = {"pix": "Pix", "credit": "CartaoCredito", "debit": "CartaoDebito", "prepaid": "CartaoPrePago", "direct": "DebitoDireto",
         "boleto": "Boleto", "transfer": "TransIntrabancaria", "bills": "Convenios", "cash": "Saques", "ted": "TED",
         "cheque": "Cheque", "doc": "DOC", "tec": "TEC"}
# Por estado: Pix enviados e recebidos, em número e em reais, e pessoas que enviaram.
FIELDS = {"sent_people": "QT_PagadorPF", "value_people": "VL_PagadorPF", "payers": "QT_PES_PagadorPF", "sent_firms": "QT_PagadorPJ",
          "value_firms": "VL_PagadorPJ", "received": "QT_RecebedorPF", "received_firms": "QT_RecebedorPJ"}
FRAUD = {"accepted": "Qtdecontestacoesaceitas", "rate": "Qtdecontestacoesaceitasacada100mil", "value": "ValorPixcontestadosaceitos",
         "returned": "PercentualdeDevolucao"}
LIMIT = 40 * 1024 * 1024
MUNICIPALITIES = 5400


def _month(text) -> str:
    text = str(text)
    if len(text) != 6 or not text.isdigit():
        raise ValueError("Mês inválido na base do Pix")
    return date(int(text[:4]), int(text[4:]), 1).isoformat()


def _get(session, url: str) -> bytes:
    with session.get(url, timeout=(10, 120), stream=True) as response:
        response.raise_for_status()
        content = bytearray()
        for part in response.iter_content(chunk_size=1 << 18):
            content.extend(part)
            if len(content) > LIMIT:
                raise ValueError("Resposta do Pix acima do tamanho esperado")
    return bytes(content)


def _rows(session, url: str) -> list[dict]:
    rows = json.loads(_get(session, url))["value"]
    if not rows:
        raise ValueError("Resposta vazia na base do Pix")
    return rows


def _unique(rows: list[dict], key) -> dict:
    found = {key(row): row for row in rows}
    if len(found) != len(rows):
        raise ValueError("Período repetido na base do Pix")
    return dict(sorted(found.items()))


def _states(session, year: int, months: set[str]) -> dict[str, dict]:
    """Soma os municípios de cada estado. O que a fonte não localiza fica só no total."""
    columns = ["AnoMes", "Municipio_Ibge", "Estado_Ibge", *FIELDS.values()]
    text = _get(session, f"{PIX}/TransacoesPixPorMunicipio(DataBase=@DataBase)?@DataBase='{year}01'"
                f"&$filter=AnoMes%20ge%20{year}01%20and%20AnoMes%20le%20{year}12&$select={','.join(columns)}&$format=text/csv").decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(text))
    if not set(columns) <= set(reader.fieldnames or []):
        raise ValueError("Colunas inesperadas no Pix por município")
    totals: dict[str, dict] = {}
    seen = set()
    for row in reader:
        month = _month(row["AnoMes"])
        if month not in months:
            continue
        if (month, row["Municipio_Ibge"]) in seen:
            raise ValueError(f"Município repetido no Pix em {month}")
        seen.add((month, row["Municipio_Ibge"]))
        # Um código de estado novo interrompe a coleta, para não sumir do total.
        place = STATES[int(row["Estado_Ibge"])][0] if row["Estado_Ibge"] not in ("null", "") else None
        values = [float(row[column].replace(",", ".")) for column in FIELDS.values()]
        for key in (place, "all") if place else ("all",):
            total = totals.setdefault(month, {}).setdefault(key, [0.0] * len(FIELDS))
            for i, value in enumerate(values):
                total[i] += value
    for month in totals:
        if sum(m == month for m, _ in seen) < MUNICIPALITIES or not set(IDS) <= set(totals[month]):
            raise ValueError(f"Municípios ausentes no Pix em {month}")
    return totals


def validate(data: dict) -> dict:
    if (not isinstance(data, dict) or data.get("schema_version") != 1
            or datetime.fromisoformat(data["collected_at"]).tzinfo is None):
        raise ValueError("Identificação inválida no Pix")
    dates, quarters, frauds = data["dates"], data["quarters"], data["fraud"]["dates"]
    collected = datetime.fromisoformat(data["collected_at"]).astimezone(BRASILIA).date().replace(day=1)
    if not dates or date.fromisoformat(dates[-1]) >= collected or dates != _months(START, date.fromisoformat(dates[-1])):
        raise ValueError("Meses ausentes ou incompletos no Pix")
    if not frauds or frauds != _months(date.fromisoformat(frauds[0]), date.fromisoformat(frauds[-1])) or frauds[-1] > dates[-1]:
        raise ValueError("Meses ausentes nas contestações do Pix")
    if not quarters or quarters != _months(date.fromisoformat(quarters[0]), date.fromisoformat(quarters[-1]))[::3]:
        raise ValueError("Trimestres ausentes nos meios de pagamento")
    if data["places"] != [{"id": sigla, "name": name} for sigla, name in STATES.values()] or set(data["states"]) != set(IDS):
        raise ValueError("Cobertura territorial incompleta no Pix")
    tables = [(data["country"], ("quantity", "value"), dates), (data["fraud"], tuple(FRAUD), frauds), (data["coverage"], ("quantity", "value"), dates),
              *((data["methods"][k], ("quantity", "value"), quarters) for k in MEANS), *((data["states"][s], tuple(FIELDS), dates) for s in IDS)]
    if set(data["methods"]) != set(MEANS):
        raise ValueError("Meios de pagamento incompletos")
    for rows, keys, span in tables:
        for key in keys:
            if len(rows[key]) != len(span) or not all(type(v) in (int, float) and math.isfinite(v) and v >= 0 for v in rows[key]):
                raise ValueError("Valor inválido na base do Pix")
    # A base por estado só tem o Pix que passa pelo sistema do Banco Central. O total também inclui o feito dentro do mesmo banco.
    for key in ("quantity", "value"):
        if not all(0.7 <= v <= 1.0 for v in data["coverage"][key]):
            raise ValueError("Soma dos estados incompatível com o total do Pix")
    for i, quarter in enumerate(quarters):
        if quarter in dates and quarter >= "2021-01-01" and dates.index(quarter) + 2 < len(dates):
            j = dates.index(quarter)
            total = sum(data["country"]["quantity"][j:j + 3])
            if abs(data["methods"]["pix"]["quantity"][i] / total - 1) > 0.02:
                raise ValueError(f"Trimestre incompatível com os meses do Pix em {quarter}")
    if not all(0 <= v <= 100 for v in data["fraud"]["returned"]):
        raise ValueError("Percentual devolvido inválido no Pix")
    return data


def load_pix(root: Path) -> dict:
    return validate(json.loads((root / FILE).read_text(encoding="utf-8")))


def collect(session, now=None) -> dict:
    now = now or datetime.now(UTC)
    current = now.astimezone(BRASILIA).date().replace(day=1).isoformat()
    monthly = _unique(_rows(session, f"{METHODS}/MeiosdePagamentosMensalDA(AnoMes=@AnoMes)?@AnoMes='202011'&$format=json"),
                      lambda r: _month(r["AnoMes"]))
    # O mês corrente já aparece por município, ainda incompleto. Vale o último mês fechado do total nacional.
    dates = [m for m in monthly if START.isoformat() <= m < current and monthly[m]["quantidadePix"] > 0]
    totals: dict[str, dict] = {}
    for year in range(START.year, int(dates[-1][:4]) + 1):
        totals |= _states(session, year, set(dates))
    dates = [m for m in dates if m in totals]
    quarterly = _unique(_rows(session, f"{METHODS}/MeiosdePagamentosTrimestralDA(trimestre=@trimestre)?@trimestre='20201'&$format=json"),
                        lambda r: date(int(r["datatrimestre"][:4]), int(r["datatrimestre"][5:7]) - 2, 1).isoformat())
    fraud = _unique(_rows(session, f"{PIX}/EstatisticasFraudesPix(Database=@Database)?@Database='202011'&$format=json"),
                    lambda r: _month(r["AnoMes"]))
    fraud = {m: r for m, r in fraud.items() if m <= dates[-1]}
    for month, row in fraud.items():
        returned = 100 * (row["ValorPixdevolvidosintegralmente"] + row["ValorPixdevolvidosparcialmente"]) / row["ValorPixcontestadosaceitos"]
        if abs(returned - row["PercentualdeDevolucao"]) > 0.05:
            raise ValueError(f"Percentual devolvido não confere em {month}")

    def everyone(month, names):
        return sum(totals[month]["all"][list(FIELDS).index(n)] for n in names)

    return validate({
        "schema_version": 1, "collected_at": now.isoformat(), "dates": dates,
        "country": {"quantity": [round(monthly[m]["quantidadePix"], 1) for m in dates], "value": [round(monthly[m]["valorPix"], 1) for m in dates]},
        "coverage": {"quantity": [round(everyone(m, ("sent_people", "sent_firms")) / 1e3 / monthly[m]["quantidadePix"], 4) for m in dates],
                     "value": [round(everyone(m, ("value_people", "value_firms")) / 1e6 / monthly[m]["valorPix"], 4) for m in dates]},
        "quarters": list(quarterly),
        "methods": {key: {"quantity": [round(r["quantidade" + name], 1) for r in quarterly.values()],
                          "value": [round(r["valor" + name], 1) for r in quarterly.values()]} for key, name in MEANS.items()},
        "fraud": {"dates": list(fraud), **{key: [r[name] for r in fraud.values()] for key, name in FRAUD.items()}},
        "places": [{"id": sigla, "name": name} for sigla, name in STATES.values()],
        "states": {s: {key: [round(totals[m][s][i]) for m in dates] for i, key in enumerate(FIELDS)} for s in IDS},
    })


def publish(root: Path, data: dict) -> bool:
    validate(data)
    if (root / FILE).exists():
        old = load_pix(root)
        if {**old, "collected_at": None} == {**data, "collected_at": None}:
            return False
        spans = [(base["dates"], base["quarters"], base["fraud"]["dates"]) for base in (data, old)]
        if any(new[0] > kept[0] or new[-1] < kept[-1] for new, kept in zip(*spans)):
            raise ValueError("Coleta anterior à já publicada ou com histórico menor")
    return replace(root / FILE, data, None)
