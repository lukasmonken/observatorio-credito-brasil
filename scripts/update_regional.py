"""Refresh eight calendar quarters from the IBGE quarterly PNAD."""
import json
import re
from pathlib import Path

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

URL = "https://servicodados.ibge.gov.br/api/v3/agregados/4099/periodos/-8/variaveis/4099"
SIDRA = "https://apisidra.ibge.gov.br/values/t/4099/n1/all/n2/all/n3/all/v/4099/p/last%208"
RETRYABLE = (429, *range(500, 600))
TARGET = Path(__file__).resolve().parents[1] / "data/regional/desocupacao.json"
IDS = {
    "N1": {"1"},
    "N2": set("1 2 3 4 5".split()),
    "N3": set("11 12 13 14 15 16 17 21 22 23 24 25 26 27 28 29 31 32 33 35 41 42 43 50 51 52 53".split()),
}


def normalize(payload):
    variable, = payload
    result, = variable["resultados"]
    if str(variable["id"]) != "4099" or variable["unidade"] != "%" or result["classificacoes"]:
        raise ValueError("Indicador inesperado")
    return _records(result["series"])


def normalize_sidra(payload):
    """Reagrupa as células do SIDRA para aplicar as mesmas regras da API de Agregados."""
    header, *cells = payload
    if header.get("D2C") != "Variável (Código)" or header.get("D3C") != "Trimestre (Código)":
        raise ValueError("Dimensões inesperadas na tabela 4099")
    groups: dict[tuple[str, str, str], dict[str, str]] = {}
    for cell in cells:
        if cell["D2C"] != "4099" or cell["MN"] != "%":
            raise ValueError("Indicador inesperado no SIDRA")
        level, code, name = "N" + cell["NC"], cell["D1C"], cell["D1N"]
        quarter = cell["D3C"]
        rates = groups.setdefault((level, code, name), {})
        if quarter in rates:
            raise ValueError("Trimestre duplicado no SIDRA")
        rates[quarter] = cell["V"]
    return _records(
        {"localidade": {"nivel": {"id": level}, "id": code, "nome": name}, "serie": rates}
        for (level, code, name), rates in groups.items()
    )


def _records(series):
    records = {}
    periods = None
    for item in series:
        loc = item["localidade"]
        key = loc["nivel"]["id"], str(loc["id"])
        rates = {q: float(v) for q, v in sorted(item["serie"].items())}
        if key in records or any(not 0 <= v <= 100 for v in rates.values()):
            raise ValueError("Localidade duplicada ou taxa inválida")
        if len(rates) != 8 or any(not re.fullmatch(r"\d{4}0[1-4]", q) for q in rates):
            raise ValueError("Janela trimestral inválida")
        quarters = [int(q[:4]) * 4 + int(q[-1]) for q in rates]
        if quarters[-1] - quarters[0] != 7 or (periods is not None and rates.keys() != periods):
            raise ValueError("Trimestres incompatíveis")
        periods = rates.keys()
        records[key] = {"level": key[0], "name": loc["nome"], "rates": rates}
    if records.keys() != {(level, code) for level, codes in IDS.items() for code in codes}:
        raise ValueError("Cobertura territorial incompleta")
    return [records[k] for k in sorted(records)]


def collect(session):
    retry = Retry(total=2, backoff_factor=1, status_forcelist=RETRYABLE,
                  retry_after_max=60, raise_on_status=False)
    session.mount("https://", HTTPAdapter(max_retries=retry))
    try:
        response = session.get(URL, params={"localidades": "N1[all]|N2[all]|N3[all]"}, timeout=(10, 60))
        response.raise_for_status()
    except requests.HTTPError as exc:
        if exc.response is None or exc.response.status_code not in (403, *RETRYABLE):
            raise
        print(f"IBGE Agregados retornou HTTP {exc.response.status_code}. Consultando a tabela 4099 pelo SIDRA.")
    except (requests.ConnectionError, requests.Timeout, requests.exceptions.ChunkedEncodingError):
        print("Falha de conexão com o IBGE Agregados. Consultando a tabela 4099 pelo SIDRA.")
    else:
        return normalize(response.json())
    response = session.get(SIDRA, timeout=(10, 60))
    response.raise_for_status()
    return normalize_sidra(response.json())


def main():
    with requests.Session() as session:
        records = collect(session)
    if TARGET.exists():
        previous = json.loads(TARGET.read_text(encoding="utf-8"))
        if max(records[0]["rates"]) < max(previous[0]["rates"]):
            raise ValueError("A consulta retornou uma janela anterior à publicada")
        if records == previous:
            print("PNAD regional sem alterações.")
            return
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    tmp = TARGET.with_suffix(".tmp")
    tmp.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(TARGET)


if __name__ == "__main__":
    main()
