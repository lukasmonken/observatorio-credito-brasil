from copy import deepcopy
import json
import pytest
from observatorio.inflation_detail import TABLES, collect, normalize, number, category_level, publish, load_detail


def response():
    header = {'D1N':'Município, Região Metropolitana e Brasil', 'D2N':'Variável', 'D3N':'Mês', 'D4N':'Geral, grupo, subgrupo, item e subitem'}
    items = [header]
    for year in (2025, 2026):
        for month in range(1, 13):
            for loc, cat, name in [('1','7169','Índice geral'), ('1','7173','1101002.Arroz'), ('3501','7169','Índice geral')]:
                for var, value in [('63','-'), ('69','-0.50'), ('2265','...'), ('66','100' if cat == '7169' else '0.8')]:
                    items.append({'NC':'1' if loc == '1' else '7', 'MN':'%', 'V':value, 'D1C':loc, 'D1N':'Brasil' if loc=='1' else 'São Paulo', 'D2C':var, 'D3C':f'{year}{month:02}', 'D4C':cat,'D4N':name})
    return items


def test_official_values_and_hierarchy_are_preserved():
    result = normalize('7060', [response()])
    assert result['rows'][0][3:] == [0.0, -0.5, None, 100.0]
    assert result['categories']['7173']['level'] == 4
    assert result['locations']['3501']['level'] == '7'
    assert len(result['rows']) == 72


@pytest.mark.parametrize('value', ['...', '..', 'X', 'x', ''])
def test_missing_is_not_zero(value):
    assert number(value) is None


@pytest.mark.parametrize('value', ['NaN','inf','unexpected'])
def test_invalid_value_rejected(value):
    with pytest.raises(ValueError):
        number(value)


def test_partial_collection_is_rejected():
    raw = response()
    raw.pop()
    with pytest.raises(ValueError, match='faltam medidas'):
        normalize('7060', [raw])


def test_conflicting_duplicates_rejected():
    raw = response()
    duplicate = dict(raw[1], V='9.9')
    with pytest.raises(ValueError, match='divergentes'):
        normalize('7060', [raw + [duplicate]])


def test_unknown_hierarchy_rejected():
    with pytest.raises(ValueError):
        category_level('999.Sem hierarquia')


def test_failed_validation_preserves_published_data(tmp_path):
    valid = normalize('7060', [response()])
    publish(tmp_path, {'7060':valid})
    previous = (tmp_path / 'data/inflation/7060.json').read_bytes()
    broken = deepcopy(valid)
    broken['rows'][0][-1] = 101
    with pytest.raises(ValueError):
        publish(tmp_path, {'7060':broken})
    assert (tmp_path / 'data/inflation/7060.json').read_bytes() == previous
    assert load_detail(tmp_path, '7060') == valid
    assert json.loads(previous)['name'] == 'IPCA'


class Aggregates:
    """Respostas mínimas da API de agregados, incluindo uma categoria sem peso local."""

    def __init__(self):
        self.requests = []
        self.revised = False
        self.partial = False

    def mount(self, *args):
        pass

    def get(self, url, params, timeout):
        territory = params["localidades"]
        count = int(url.split("/periodos/-")[1].split("/")[0])
        self.requests.append((count, territory))
        locations = {"1": "N1", "3501": "N7", "5300108": "N6"}
        categories = {
            "7169": "Índice geral", "7170": "1.Alimentação", "7171": "11.Alimentos",
            "7172": "1101.Cereais", "7173": "1101002.Arroz", "7174": "1101003.Outro",
        }
        if params["classificacao"] == "315[7169]":
            categories = {"7169": "Índice geral"}
        months = [f"{y}{m:02d}" for y in range(2023, 2026) for m in range(1, 13)][-count:]
        raw = []
        for var in TABLES["7060"]["variables"]:
            results = []
            for code, name in categories.items():
                series = []
                for loc, level in locations.items():
                    if "|" not in territory and territory != f"{level}[{loc}]":
                        continue
                    value = "-" if code == "7174" and loc != "1" else "1.25"
                    values = {ref: value for ref in months}
                    if code == "7173" and var == "63":
                        if self.revised:
                            values[months[-1]] = "2.00"
                        if self.partial:
                            values.pop(months[0])
                    series.append({"localidade": {"id": loc, "nome": loc, "nivel": {"id": level}}, "serie": values})
                results.append({"classificacoes": [{"id": "315", "categoria": {code: name}}], "series": series})
            raw.append({"id": var, "unidade": "%", "resultados": results})

        class Response:
            def raise_for_status(self):
                pass

            def json(self):
                return raw

        return Response()


def test_full_and_incremental_collection_are_consistent_and_idempotent(tmp_path):
    api = Aggregates()
    full = collect("7060", api)
    assert len(api.requests) == 4
    assert {meta["level"] for meta in full["locations"].values()} == {"1", "6", "7"}
    assert len([r for r in full["rows"] if r[1:3] == ["3501", "7173"]]) == 36
    assert not any(r[1:3] == ["3501", "7174"] for r in full["rows"])
    original = publish(tmp_path, {"7060": full})
    api.requests.clear()
    same = collect("7060", api, previous=full)
    assert [count for count, _ in api.requests] == [36, 2]
    assert publish(tmp_path, {"7060": same}) == original
    assert load_detail(tmp_path, "7060") == full
    api.revised = True
    revised = collect("7060", api, previous=full)
    assert publish(tmp_path, {"7060": revised}) != original
    assert [r[3] for r in revised["rows"] if r[1:3] == ["3501", "7173"]] == [1.25] * 35 + [2.0]


def test_partial_regional_data_cannot_erase_history(tmp_path):
    api = Aggregates()
    full = collect("7060", api)
    publish(tmp_path, {"7060": full})
    api.partial = True
    with pytest.raises(ValueError, match="incompleta"):
        collect("7060", api, previous=full)
    missing = deepcopy(full)
    missing["rows"] = [r for r in full["rows"] if r[1:3] != ["3501", "7173"]]
    with pytest.raises(ValueError, match="suprimiu"):
        publish(tmp_path, {"7060": missing})
    assert load_detail(tmp_path, "7060") == full
