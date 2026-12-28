"""Tarifas de serviços para pessoas físicas, declaradas por cada instituição ao Banco Central."""

from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime
import json
import math
from pathlib import Path
from urllib.parse import quote

from observatorio.focus_client import ServiceUnavailable, fetch_json
from observatorio.monthly import replace

FILE = Path("data/extensions/bank_fees.json")
API = "https://olinda.bcb.gov.br/olinda/servico/Informes_ListaTarifasPorInstituicaoFinanceira/versao/v1/odata/"
# Código do segmento na fonte e tipo no site: bancos e financeiras.
GROUPS = {"03": "bank", "07": "finance"}
# Sem mudança nas tarifas, a data da consulta é renovada a cada seis dias.
RENEW_DAYS = 6


def _query(session, call: str, **parameters) -> list[dict]:
    names = ",".join(f"{key}=@{key}" for key in parameters)
    values = "&".join(f"@{key}={quote(repr(value))}" for key, value in parameters.items())
    payload = fetch_json(session, f"{API}{call}({names})?{values}&$format=json")
    rows = payload.get("value")
    if not isinstance(rows, list) or "@odata.nextLink" in payload:
        raise ValueError(f"Resposta parcial em {call}")
    return rows


def _text(value: str) -> str:
    return " ".join(value.split())


def collect(session, old: dict | None = None, now: datetime | None = None) -> dict:
    banks: dict[str, list[str]] = {}
    for group, kind in GROUPS.items():
        rows = _query(session, "ListaInstituicoesDeGrupoConsolidado", CodigoGrupoConsolidado=group)
        if not rows:
            raise ValueError(f"Segmento {group} sem instituições")
        for row in rows:
            banks.setdefault(row["Cnpj"], [_text(row["Nome"]), kind])

    def fees(cnpj: str) -> list[dict] | None:
        try:
            return _query(session, "ListaTarifasPorInstituicaoFinanceira", PessoaFisicaOuJuridica="F", CNPJ=cnpj)
        except ServiceUnavailable:
            return None

    with ThreadPoolExecutor(4) as pool:
        answers = dict(zip(banks, pool.map(fees, banks), strict=True))
    failed = sorted(cnpj for cnpj, rows in answers.items() if rows is None)
    if len(failed) > len(banks) / 20:
        raise ServiceUnavailable(f"{len(failed)} de {len(banks)} instituições sem resposta")
    services: dict[str, str] = {}
    table: dict[str, list[list]] = {}
    for cnpj, declared in answers.items():
        for row in declared or []:
            # Poucas tarifas são declaradas em porcentagem. Elas não se comparam com valores em reais.
            if row["TipoValor"] != "Real":
                continue
            services[row["CodigoServico"]] = _text(row["Servico"])
            table.setdefault(row["CodigoServico"], []).append([cnpj, row["ValorMaximo"], row["DataVigencia"]])
    # Quem não respondeu mantém o que já estava publicado.
    previous = old or {"fees": {}, "services": {}}
    for code, rows in previous["fees"].items():
        kept = [row for row in rows if row[0] in failed]
        if kept:
            services.setdefault(code, previous["services"][code])
            table.setdefault(code, []).extend(kept)
    used = {row[0] for rows in table.values() for row in rows}
    return validate({"schema_version": 1, "collected_at": (now or datetime.now(UTC)).isoformat(),
                     "services": dict(sorted(services.items())), "banks": {k: v for k, v in sorted(banks.items()) if k in used},
                     "fees": {code: sorted(rows) for code, rows in sorted(table.items())}})


def validate(data: dict) -> dict:
    if not isinstance(data, dict) or data.get("schema_version") != 1:
        raise ValueError("Identificação inválida nas tarifas")
    collected, banks, fees = datetime.fromisoformat(data["collected_at"]), data["banks"], data["fees"]
    if collected.tzinfo is None or data["services"].keys() != fees.keys() or not {"1210", "1315", "1501"} <= fees.keys():
        raise ValueError("Lista de serviços incompleta nas tarifas")
    if not all(len(k) == 8 and k.isdigit() and name and kind in GROUPS.values() for k, (name, kind) in banks.items()):
        raise ValueError("Instituição inválida nas tarifas")
    used = set()
    for code, rows in fees.items():
        codes = [row[0] for row in rows]
        if not rows or codes != sorted(set(codes)) or not set(codes) <= banks.keys():
            raise ValueError(f"Instituições ausentes ou repetidas no serviço {code}")
        for cnpj, value, since in rows:
            if type(value) not in (int, float) or not math.isfinite(value) or value < 0:
                raise ValueError(f"Tarifa inválida: {code}, {cnpj}")
            date.fromisoformat(since)
        used.update(codes)
    if used != banks.keys() or sum(kind == "bank" for _, kind in banks.values()) < 80:
        raise ValueError("Cobertura insuficiente nas tarifas")
    return data


def load_bank_fees(root: Path) -> dict:
    return validate(json.loads((Path(root) / FILE).read_text(encoding="utf-8")))


def publish(root: Path, data: dict) -> bool:
    validate(data)
    if (root / FILE).exists():
        old = load_bank_fees(root)
        age = datetime.fromisoformat(data["collected_at"]) - datetime.fromisoformat(old["collected_at"])
        if {**old, "collected_at": None} == {**data, "collected_at": None} and age.days < RENEW_DAYS:
            return False
        before, after = (sum(map(len, item["fees"].values())) for item in (old, data))
        if after < before * 0.7:
            raise ValueError("A fonte trouxe bem menos tarifas do que a coleta anterior")
    return replace(root / FILE, data, None)
