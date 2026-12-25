"""Indicadores anuais do Brasil e de outros países, do Banco Mundial."""

import json
import math
from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory

from observatorio.credit_detail import BRASILIA

FILE = Path("data/extensions/world.json")
URL = "https://api.worldbank.org/v2/country/{countries}/indicator/{indicator}"
FIRST_YEAR = 2000
# Código do Banco Mundial, nome e grupo.
COUNTRIES = [{"code": code, "name": name, "group": group} for code, name, group in (
    ("BRA", "Brasil", "latin"), ("ARG", "Argentina", "latin"), ("CHL", "Chile", "latin"), ("COL", "Colômbia", "latin"),
    ("MEX", "México", "latin"), ("PER", "Peru", "latin"), ("URY", "Uruguai", "latin"),
    ("DEU", "Alemanha", "advanced"), ("AUS", "Austrália", "advanced"), ("CAN", "Canadá", "advanced"),
    ("KOR", "Coreia do Sul", "advanced"), ("USA", "Estados Unidos", "advanced"), ("JPN", "Japão", "advanced"),
    ("GBR", "Reino Unido", "advanced"), ("EMU", "Zona do euro", "advanced"),
    ("ZAF", "África do Sul", "emerging"), ("CHN", "China", "emerging"), ("IND", "Índia", "emerging"),
    ("IDN", "Indonésia", "emerging"), ("RUS", "Rússia", "emerging"), ("TUR", "Turquia", "emerging"),
)]
CODES = [c["code"] for c in COUNTRIES]
# Chave: indicador do Banco Mundial e limites plausíveis.
INDICATORS = {
    "inflation": ("FP.CPI.TOTL.ZG", -20, 10_000), "gdp": ("NY.GDP.MKTP.KD.ZG", -60, 60),
    "income": ("NY.GDP.PCAP.PP.KD", 300, 400_000), "unemployment": ("SL.UEM.TOTL.ZS", 0, 70),
    "credit": ("FS.AST.PRVT.GD.ZS", 0, 500), "default": ("FB.AST.NPER.ZS", 0, 70),
}

# O Banco Mundial não publica a inadimplência da zona do euro.
UNPUBLISHED = {("default", "EMU")}


def fetch(session, indicator: str, last_year: int) -> dict[str, dict[int, float]]:
    response = session.get(URL.format(countries=";".join(CODES), indicator=indicator),
                           params={"format": "json", "per_page": 20000, "date": f"{FIRST_YEAR}:{last_year}"}, timeout=(10, 60))
    response.raise_for_status()
    body = response.json()
    if not isinstance(body, list) or len(body) != 2 or not body[1]:
        raise ValueError(f"Resposta inesperada do Banco Mundial em {indicator}")
    header, rows = body
    if header["pages"] != 1 or header["total"] != len(rows):
        raise ValueError(f"Resposta incompleta do Banco Mundial em {indicator}")
    out: dict[str, dict[int, float]] = {code: {} for code in CODES}
    seen = set()
    for row in rows:
        code, year = row["countryiso3code"], int(row["date"])
        if row["indicator"]["id"] != indicator or code not in out or (code, year) in seen:
            raise ValueError(f"Linha inesperada ou repetida do Banco Mundial em {indicator}")
        seen.add((code, year))
        if row["value"] is not None:
            out[code][year] = round(float(row["value"]), 4)
    return out


def collect(session, now: datetime) -> dict:
    found = {key: fetch(session, indicator, now.year) for key, (indicator, _, _) in INDICATORS.items()}
    last = max(year for countries in found.values() for values in countries.values() for year in values)
    years = list(range(FIRST_YEAR, last + 1))
    return validate({
        "schema_version": 1, "collected_at": now.astimezone(UTC).isoformat(), "years": years, "countries": COUNTRIES,
        "indicators": {key: indicator for key, (indicator, _, _) in INDICATORS.items()},
        "series": {key: {code: [values.get(y) for y in years] for code, values in countries.items()}
                   for key, countries in found.items()},
    })


def validate(payload: dict) -> dict:
    if (not isinstance(payload, dict) or payload.get("schema_version") != 1 or payload.get("countries") != COUNTRIES
            or payload.get("indicators") != {key: indicator for key, (indicator, _, _) in INDICATORS.items()}):
        raise ValueError("Catálogo internacional inválido")
    collected = datetime.fromisoformat(str(payload.get("collected_at")))
    years, series = payload.get("years"), payload.get("series")
    if (collected.tzinfo is None or not isinstance(years, list) or not years
            or years != list(range(FIRST_YEAR, FIRST_YEAR + len(years))) or years[-1] > collected.astimezone(BRASILIA).year):
        raise ValueError("Anos inválidos nos dados internacionais")
    if not isinstance(series, dict) or set(series) != set(INDICATORS):
        raise ValueError("Indicadores ausentes nos dados internacionais")
    for key, (_, low, high) in INDICATORS.items():
        if set(series[key]) != set(CODES):
            raise ValueError(f"Países ausentes em {key}")
        for code, values in series[key].items():
            if len(values) != len(years) or ((key, code) not in UNPUBLISHED and all(v is None for v in values)):
                raise ValueError(f"Histórico vazio ou incompleto em {key} · {code}")
            if any(v is not None and (type(v) not in (int, float) or not math.isfinite(v) or not low <= v <= high) for v in values):
                raise ValueError(f"Valor inválido em {key} · {code}")
        # O Brasil é a referência da página: precisa de dado recente em todos os indicadores.
        if all(v is None for v in series[key]["BRA"][-4:]):
            raise ValueError(f"Brasil sem dado recente em {key}")
    return payload


def count(payload: dict) -> int:
    return sum(v is not None for countries in payload["series"].values() for values in countries.values() for v in values)


def load_world(root: Path) -> dict:
    return validate(json.loads((root / FILE).read_text(encoding="utf-8")))


def publish(root: Path, payload: dict) -> bool:
    validate(payload)
    target = root / FILE
    if target.exists():
        old = load_world(root)
        if (old["years"], old["series"]) == (payload["years"], payload["series"]):
            return False
        if payload["years"][-1] < old["years"][-1] or count(payload) < 0.95 * count(old):
            raise ValueError("Coleta com menos dados que a já publicada")
    target.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=target.parent) as staging:
        temp = Path(staging) / target.name
        temp.write_text(json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n", encoding="utf-8")
        temp.replace(target)
    return True
