"""Atualiza o recorte mensal do MDIC, sem depender do BCB ou de credenciais."""

from argparse import ArgumentParser
from collections import Counter
from datetime import date
from itertools import groupby
import json
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile
from time import sleep

import requests

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.comex import (
    OTHER,
    RESIDUAL,
    SOURCE,
    TARGET,
    TOP,
    WINDOW,
    calendar,
    load_comex,
    validate,
)

API = "https://api-comexstat.mdic.gov.br/general"


def query(session, payload=None):
    for attempt in range(3):
        try:
            if payload is None:
                response = session.get(API + "/dates/updated", timeout=(10, 40))
            else:
                response = session.post(
                    API + "?language=pt", json=payload, timeout=(10, 60)
                )
            response.raise_for_status()
            result = response.json()
            if (
                result.get("success")
                and result.get("data")
                and (payload is None or result["data"].get("list"))
            ):
                return result["data"]
            raise ValueError("Consulta recusada pelo Comex Stat")
        except (requests.RequestException, ValueError):
            if attempt == 2:
                raise
            sleep(5 * (attempt + 1))


def release(session):
    meta = query(session)
    end = date(int(meta["year"]), int(meta["monthNumber"]), 1)
    updated = date.fromisoformat(meta["updated"])
    if updated.replace(day=1) <= end or updated > date.today():
        raise ValueError("Data da publicação do MDIC inválida")
    return end, updated


def rows(session, flow, months, details):
    result = query(
        session,
        {
            "flow": flow,
            "monthDetail": True,
            "filters": [],
            "metrics": ["metricFOB"],
            "period": {"from": months[0][:7], "to": months[-1][:7]},
            "details": details,
        },
    )
    for row in result["list"]:
        month = date(int(row["year"]), int(row["monthNumber"]), 1).isoformat()
        raw = row["metricFOB"]
        if month not in months or not str(raw).isdecimal():
            raise ValueError("Mês ou valor FOB inesperado")
        yield month, row, int(raw)


def collect(session, end, updated):
    months = calendar(end)
    totals = [[0, 0] for _ in months]
    turnover: Counter[str] = Counter()
    products = {"NA": RESIDUAL}
    cells: Counter[tuple[str, str, int]] = Counter()
    # A API aplica os meses inicial e final a cada ano. Nunca cruzar dezembro.
    for _, part in groupby(months, key=lambda m: m[:4]):
        year = list(part)
        for side, flow in enumerate(("export", "import")):
            for month, _, amount in rows(session, flow, year, []):
                pair = totals[months.index(month)]
                if pair[side] or not amount:
                    raise ValueError("Total do MDIC repetido ou nulo")
                pair[side] = amount
            residual: dict[tuple[str, str], int] = {}
            for month, row, amount in rows(session, flow, year, ["country"]):
                country = row["country"].strip()
                if not country or country == OTHER or (month, country) in residual:
                    raise ValueError("Parceiro inválido ou duplicado")
                residual[month, country] = amount
                turnover[country] += amount
            # O total do país pode incluir valores sem SH2. Conferir a dimensão
            # oposta para não tratar um lote truncado como diferença legítima.
            chapters: dict[tuple[str, str], int] = {}
            for month, row, amount in rows(session, flow, year, ["chapter"]):
                code, label = row["chapterCode"], row["chapter"].strip()
                if (
                    (month, code) in chapters
                    or code == "NA"
                    or products.setdefault(code, label) != label
                ):
                    raise ValueError("Capítulo duplicado ou classificação alterada")
                chapters[month, code] = amount
            for i in range(0, len(year), 4):
                batch = year[i : i + 4]
                print(
                    f"Comex Stat · {flow} · {batch[0][:7]} a {batch[-1][:7]}",
                    flush=True,
                )
                for month, row, amount in rows(
                    session, flow, batch, ["country", "chapter"]
                ):
                    country = row["country"].strip()
                    code, label = row["chapterCode"], row["chapter"].strip()
                    if (month, code) not in chapters or products[code] != label:
                        raise ValueError("Mudança na classificação de produtos")
                    key = (country, code, 2 * months.index(month) + side)
                    if key in cells or (month, country) not in residual:
                        raise ValueError("Detalhe repetido ou sem parceiro")
                    cells[key] = amount
                    residual[month, country] -= amount
                    chapters[month, code] -= amount
            if any(chapters.values()):
                raise ValueError("Detalhamento divergente dos totais por capítulo")
            for (month, country), amount in residual.items():
                if amount < 0:
                    raise ValueError("Soma dos capítulos supera o total do parceiro")
                cells[country, "NA", 2 * months.index(month) + side] = amount

    countries = sorted(turnover, key=lambda c: (-turnover[c], c))[:TOP] + [OTHER]
    products = dict(sorted(products.items()))
    matrix = {(c, k): [0] * (2 * WINDOW) for c in countries for k in products}
    for (country, code, i), amount in cells.items():
        matrix[country if country in countries else OTHER, code][i] += amount
    return validate(
        {
            "source_url": SOURCE,
            "source_updated_at": updated.isoformat(),
            "unit": "US$ FOB",
            "months": months,
            "countries": countries,
            "products": products,
            "totals": totals,
            "series": [
                [country, code, *values] for (country, code), values in matrix.items()
            ],
        }
    )


def update(root: Path, session, refresh=False):
    path = root / TARGET
    previous = load_comex(root) if path.exists() else None
    end, updated = release(session)
    if previous:
        old = (previous["months"][-1], previous["source_updated_at"])
        current = (end.isoformat(), updated.isoformat())
        if any(a < b for a, b in zip(current, old)):
            raise ValueError("A publicação do MDIC retrocedeu")
        if current == old and not refresh:
            return False
    data = collect(session, end, updated)
    if release(session) != (end, updated):
        raise ValueError("A fonte mudou durante a coleta")
    if data == previous:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(
        "w", encoding="utf-8", dir=path.parent, delete=False
    ) as tmp:
        staged = Path(tmp.name)
        try:
            json.dump(data, tmp, ensure_ascii=False, separators=(",", ":"))
            tmp.write("\n")
            tmp.close()
            staged.replace(path)
        finally:
            staged.unlink(missing_ok=True)
    return True


if __name__ == "__main__":
    parser = ArgumentParser()
    parser.add_argument(
        "--refresh", action="store_true", help="Revalidar a edição já publicada"
    )
    with requests.Session() as session:
        changed = update(ROOT, session, parser.parse_args().refresh)
    print("Comex Stat atualizado" if changed else "Comex Stat sem alterações")
