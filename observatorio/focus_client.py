"""Projeções diárias da pesquisa Focus, sem misturar bases de cálculo."""

from datetime import date
import json
import logging
import math
import re
import time
from urllib.parse import quote, urlencode, urlsplit

import requests

OLINDA = "https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/"
MAX_BYTES = 8 * 1024 * 1024
MAX_ROWS = 10_000
START_YEAR = 2010
TRANSIENT_HTTP = {408, 429, 500, 502, 503, 504}
Forecasts = dict[date, dict[str, float]]
LOGGER = logging.getLogger(__name__)


def _download(session: requests.Session, url: str) -> bytes:
    with session.get(
        url, timeout=(10, 45), stream=True, allow_redirects=False,
        headers={
            "Accept": "application/json",
            "User-Agent": "ObservatorioBrasil/1.0 (+https://lukasmonken.github.io/observatorio-credito-brasil/)",
        },
    ) as response:
        response.raise_for_status()
        if response.status_code != 200:
            raise ValueError("Resposta inesperada do BCB")
        content = bytearray()
        for part in response.iter_content(chunk_size=65536):
            if len(content) + len(part) > MAX_BYTES:
                raise ValueError("Resposta do BCB excede o limite de tamanho")
            content.extend(part)
        return bytes(content)


def fetch_json(session: requests.Session, url: str) -> dict:
    """Consultar o BCB com até duas novas tentativas em falhas transitórias."""
    parsed = urlsplit(url)
    if parsed.scheme != "https" or parsed.netloc not in {
        "olinda.bcb.gov.br",
        "www.bcb.gov.br",
    }:
        raise ValueError("URL fora dos serviços oficiais do BCB")
    for attempt in range(3):
        try:
            body = _download(session, url)
            try:
                payload = json.loads(body)
            except (json.JSONDecodeError, UnicodeDecodeError):
                # O serviço pode devolver HTTP 200 com uma página de erro.
                kind = "HTML/XML" if body.lstrip().startswith(b"<") else "conteúdo inválido"
                detail = f"{parsed.path}: HTTP 200 sem JSON ({kind}, {len(body)} bytes)"
                if attempt == 2:
                    raise ValueError(detail) from None
                LOGGER.warning("%s. Nova tentativa em %s s.", detail, 2**attempt)
                time.sleep(2**attempt)
                continue
            if not isinstance(payload, dict):
                raise ValueError("Formato JSON inesperado do BCB")
            return payload
        except requests.HTTPError as exc:
            if (
                attempt == 2
                or exc.response is None
                or exc.response.status_code not in TRANSIENT_HTTP
            ):
                raise
        except (
            requests.Timeout,
            requests.ConnectionError,
            requests.exceptions.ChunkedEncodingError,
        ):
            if attempt == 2:
                raise
        time.sleep(2**attempt)
    raise RuntimeError("Falha ao consultar o BCB")


def _reference(value: object, indicator: str) -> str:
    if not isinstance(value, str):
        raise ValueError("Referência Focus ausente")
    if indicator == "Selic":
        if not re.fullmatch(r"R[1-8]/[1-9][0-9]{3}", value):
            raise ValueError("Reunião do Copom inválida")
        return value
    if not re.fullmatch(r"(0[1-9]|1[0-2])/[1-9][0-9]{3}", value):
        raise ValueError("Mês de referência do IPCA inválido")
    return f"{value[3:]}-{value[:2]}-01"


def _fetch_series(session: requests.Session, as_of: date, indicator: str) -> Forecasts:
    if indicator == "Selic":
        endpoint, field = "ExpectativasMercadoSelic", "Reuniao"
    else:
        endpoint, field = "ExpectativaMercadoMensais", "DataReferencia"
    result: Forecasts = {}
    for year in range(START_YEAR, as_of.year + 1):
        start, end = date(year, 1, 1), min(as_of, date(year, 12, 31))
        # O Olinda aceita espaços como %20 e rejeita a codificação com +.
        query = urlencode(
            {
                "$filter": (
                    f"Indicador eq '{indicator}' and baseCalculo eq 0 "
                    f"and Data ge '{start}' and Data le '{end}'"
                ),
                "$select": f"Indicador,Data,{field},Mediana,baseCalculo",
                "$orderby": "Data desc",
                "$top": MAX_ROWS,
                "$format": "json",
            },
            quote_via=quote,
            safe="$,",
        )
        payload = fetch_json(session, OLINDA + endpoint + "?" + query)
        rows = payload.get("value")
        if not isinstance(rows, list) or (not rows and year < as_of.year):
            raise ValueError(
                f"Resposta anual Focus inválida para {indicator} em {year}"
            )
        if (
            len(rows) >= MAX_ROWS
            or payload.get("@odata.nextLink")
            or payload.get("@odata.count", len(rows)) != len(rows)
        ):
            raise ValueError(f"Resposta Focus truncada para {indicator} em {year}")
        for row in rows:
            if (
                not isinstance(row, dict)
                or row.get("Indicador") != indicator
                or type(row.get("baseCalculo")) is not int
                or row["baseCalculo"] != 0
            ):
                raise ValueError(
                    f"Indicador ou base de cálculo Focus incorretos em {year}"
                )
            observed = row.get("Data")
            if not isinstance(observed, str) or not re.fullmatch(
                r"[0-9]{4}-[0-9]{2}-[0-9]{2}", observed
            ):
                raise ValueError("Data de observação Focus inválida")
            day = date.fromisoformat(observed)
            if not start <= day <= end:
                raise ValueError(f"Data Focus fora da consulta em {year}")
            key = _reference(row.get(field), indicator)
            value = row.get("Mediana")
            if (
                not isinstance(value, (int, float))
                or isinstance(value, bool)
                or not math.isfinite(value)
                or value <= -100
            ):
                raise ValueError(
                    f"Mediana Focus inválida para {indicator} em {day} ({key})"
                )
            by_reference = result.setdefault(day, {})
            if key in by_reference:
                raise ValueError(
                    f"Projeção Focus duplicada para {indicator} em {day} ({key})"
                )
            by_reference[key] = float(value)
    if not result:
        raise ValueError(f"Histórico do Focus sem projeções de {indicator}")
    return result


def fetch_expectations(
    session: requests.Session, as_of: date
) -> tuple[Forecasts, Forecasts]:
    """Devolver as medianas da base 0 por data, reunião da Selic e mês do IPCA."""
    return _fetch_series(session, as_of, "Selic"), _fetch_series(session, as_of, "IPCA")
