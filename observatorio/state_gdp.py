"""PIB dos estados, por habitante e por atividade, do Sistema de Contas Regionais do IBGE."""

import json
from datetime import UTC, datetime
from pathlib import Path

from observatorio.informality import fetch
from observatorio.monthly import replace

FILE = Path("data/extensions/state_gdp.json")
API, SURVEY = "https://servicodados.ibge.gov.br/api/v1/pesquisas", 10060
GDP, PER_CAPITA, ADDED = 60147, 60148, 60149
# PIB do Brasil nas Contas Nacionais Anuais, em milhões de reais.
NATIONAL_TABLE, NATIONAL_VARIABLE = 6784, 9808
# A soma dos estados em 2013 ainda não acompanha a revisão do PIB nacional.
FIRST = 2014
SECTORS = {"farming": 60151, "mining": 60158, "manufacturing": 60159, "construction": 60156, "utilities": 60157,
           "trade": 60167, "transport": 63048, "information": 60169, "finance": 60163, "real_estate": 60164,
           "public": 60161, "other": 286627}
STATES = {
    11: ("RO", "Rondônia"), 12: ("AC", "Acre"), 13: ("AM", "Amazonas"), 14: ("RR", "Roraima"), 15: ("PA", "Pará"),
    16: ("AP", "Amapá"), 17: ("TO", "Tocantins"), 21: ("MA", "Maranhão"), 22: ("PI", "Piauí"), 23: ("CE", "Ceará"),
    24: ("RN", "Rio Grande do Norte"), 25: ("PB", "Paraíba"), 26: ("PE", "Pernambuco"), 27: ("AL", "Alagoas"),
    28: ("SE", "Sergipe"), 29: ("BA", "Bahia"), 31: ("MG", "Minas Gerais"), 32: ("ES", "Espírito Santo"),
    33: ("RJ", "Rio de Janeiro"), 35: ("SP", "São Paulo"), 41: ("PR", "Paraná"), 42: ("SC", "Santa Catarina"),
    43: ("RS", "Rio Grande do Sul"), 50: ("MS", "Mato Grosso do Sul"), 51: ("MT", "Mato Grosso"),
    52: ("GO", "Goiás"), 53: ("DF", "Distrito Federal"),
}
IDS = [sigla for sigla, _ in STATES.values()]


def validate(data: dict) -> dict:
    if (not isinstance(data, dict) or data.get("schema_version") != 1 or data.get("survey") != SURVEY
            or datetime.fromisoformat(data["collected_at"]).tzinfo is None):
        raise ValueError("Identificação inválida no PIB dos estados")
    years, sector_years = data["years"], data["sector_years"]
    if not years or years != list(range(FIRST, FIRST + len(years))):
        raise ValueError("Anos ausentes ou fora de ordem no PIB dos estados")
    if not sector_years or sector_years != years[years.index(sector_years[0]):][:len(sector_years)]:
        raise ValueError("Anos das atividades fora de ordem no PIB dos estados")
    if data["places"] != [{"id": sigla, "name": name} for sigla, name in STATES.values()]:
        raise ValueError("Cobertura territorial incompleta no PIB dos estados")
    if set(data["sectors"]) != set(SECTORS):
        raise ValueError("Atividades incompletas no PIB dos estados")
    tables = [(data["gdp"], years, 1, 1e8), (data["per_capita"], years, 3000, 1e6),
              *((values, sector_years, -1e8, 1e8) for values in data["sectors"].values())]
    for rows, span, low, high in tables:
        if set(rows) != set(IDS) or any(len(v) != len(span) or not all(
                type(x) in (int, float) and low <= x <= high for x in v) for v in rows.values()):
            raise ValueError("Valor inválido no PIB dos estados")
    for i, year in enumerate(sector_years, years.index(sector_years[0])):
        for sigla in IDS:
            parts = [values[sigla][i - years.index(sector_years[0])] for values in data["sectors"].values()]
            gdp = data["gdp"][sigla][i]
            # O valor é negativo quando os custos da atividade passam da produção. Na fonte, isso é raro e pequeno.
            if min(parts) < -0.01 * gdp:
                raise ValueError(f"Atividade negativa demais em {sigla}, {year}")
            # O PIB soma o valor das atividades e os impostos sobre produtos.
            if not 0.7 <= sum(parts) / gdp <= 1.01:
                raise ValueError(f"Atividades incompatíveis com o PIB em {sigla}, {year}")
    return data


def load_state_gdp(root: Path) -> dict:
    return validate(json.loads((root / FILE).read_text(encoding="utf-8")))


def _number(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def collect(session, now=None) -> dict:
    codes = "|".join(map(str, STATES))
    chosen = [GDP, PER_CAPITA, ADDED, *SECTORS.values()]
    response = session.get(f"{API}/{SURVEY}/indicadores/{'|'.join(map(str, chosen))}/resultados/{codes}", timeout=(10, 60))
    response.raise_for_status()
    found = {int(item["id"]): {int(r["localidade"]): {int(y): _number(v) for y, v in r["res"].items()} for r in item["res"]}
             for item in response.json()}
    if set(found) != set(chosen) or any(set(rows) != set(STATES) for rows in found.values()):
        raise ValueError("Resposta incompleta nas Contas Regionais")

    def complete(items):
        """Anos em que todos os estados têm todos os indicadores."""
        every = {y for rows in found.values() for values in rows.values() for y in values if y >= FIRST}
        return sorted(y for y in every if all(found[i][s].get(y) is not None for i in items for s in STATES))

    (_, values), = fetch(session, NATIONAL_TABLE, NATIONAL_VARIABLE).values()
    national = {int(y): v for y, v in values.items() if v is not None}
    years = [y for y in complete((GDP, PER_CAPITA)) if y in national]
    for year in years:
        total = sum(found[GDP][s][year] for s in STATES)
        if abs(total / national[year] - 1) > 0.01:
            raise ValueError(f"Soma dos estados difere do PIB do Brasil em {year}")
    sector_years = [y for y in complete((ADDED, *SECTORS.values())) if y in years]
    for year in sector_years:
        for code, (sigla, _) in STATES.items():
            if abs(sum(found[i][code][year] for i in SECTORS.values()) - found[ADDED][code][year]) > 10:
                raise ValueError(f"Soma das atividades difere do total em {sigla}, {year}")

    def pick(item, span, cast):
        return {sigla: [cast(found[item][code][y]) for y in span] for code, (sigla, _) in STATES.items()}

    return validate({
        "schema_version": 1, "collected_at": (now or datetime.now(UTC)).isoformat(), "survey": SURVEY,
        "years": years, "sector_years": sector_years,
        "places": [{"id": sigla, "name": name} for sigla, name in STATES.values()],
        "gdp": pick(GDP, years, int), "per_capita": pick(PER_CAPITA, years, float),
        "sectors": {key: pick(item, sector_years, int) for key, item in SECTORS.items()},
    })


def publish(root: Path, data: dict) -> bool:
    validate(data)
    if (root / FILE).exists():
        old = load_state_gdp(root)
        if {**old, "collected_at": None} == {**data, "collected_at": None}:
            return False
        if data["years"][-1] < old["years"][-1] or not set(old["sector_years"]) <= set(data["sector_years"]):
            raise ValueError("Coleta com menos dados que a já publicada")
    return replace(root / FILE, data, None)
