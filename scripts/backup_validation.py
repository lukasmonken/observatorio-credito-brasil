"""Confere os insumos do Pages que ficam fora do snapshot principal."""

from collections import Counter
import json
from pathlib import Path
import re

from observatorio import focus, ifdata, inflation_detail, treasury
from observatorio.extensions import FILES, LOADERS
from observatorio.monitoring import read_status, timestamp
from scripts.update_regional import IDS

REGIONAL_FILE = "data/regional/desocupacao.json"
EXTRA_FILES = (
    "data/processed/monitoring.json",
    REGIONAL_FILE,
    *FILES,
    *(f"data/inflation/{table}.json" for table in sorted(inflation_detail.TABLES)),
    focus.TARGET.as_posix(),
    treasury.TARGET.as_posix(),
    ifdata.TARGET.as_posix(),
)


def _check_monitoring(root: Path, snapshot_id: str) -> None:
    state = read_status(root)
    if not state or state["status"] == "running":
        raise ValueError("Monitoramento ausente ou coleta em andamento")
    started = timestamp(state["started_at"])
    ended = timestamp(state["ended_at"])
    last = timestamp(state["last_success_at"])
    if ended < started or state.get("snapshot_id", snapshot_id) != snapshot_id:
        raise ValueError("Monitoramento incompatível com o snapshot")
    # monitor_update.finish só grava o ID em caso de sucesso. Uma falha
    # posterior mantém a base válida e o horário do último sucesso.
    if state["status"] == "success":
        if state.get("snapshot_id") != snapshot_id or last != ended or state.get("failed_series"):
            raise ValueError("Sucesso do monitoramento incompatível com o snapshot")
    elif last > started:
        raise ValueError("Último sucesso posterior ao início da tentativa sem sucesso")


def _check_regional(rows: list) -> None:
    # O JSON normalizado conserva nível e nome, sem os códigos territoriais.
    if not isinstance(rows, list) or Counter(r["level"] for r in rows) != {
        level: len(codes) for level, codes in IDS.items()
    }:
        raise ValueError("Cobertura territorial incompleta na PNAD")
    names = set()
    periods = None
    for row in rows:
        name, level, rates = row["name"], row["level"], row["rates"]
        if (not isinstance(name, str) or not name.strip() or (level, name) in names
                or (level == "N1" and name != "Brasil")):
            raise ValueError("Território duplicado ou inválido na PNAD")
        names.add((level, name))
        if (not isinstance(rates, dict) or len(rates) != 8
                or any(not re.fullmatch(r"[0-9]{4}0[1-4]", key) for key in rates)):
            raise ValueError("Janela trimestral inválida na PNAD")
        quarters = sorted(int(key[:4]) * 4 + int(key[-1]) for key in rates)
        if quarters[-1] - quarters[0] != 7 or (periods is not None and periods != quarters):
            raise ValueError("Trimestres incompatíveis na PNAD")
        periods = quarters
        if any(type(v) not in (float, int) or not 0 <= v <= 100 for v in rates.values()):
            raise ValueError("Taxa de desocupação inválida na PNAD")


def validate_supplements(root: Path, snapshot_id: str, absent=frozenset()) -> None:
    """Exige todas as bases, mesmo quando o build aceita uma seção ausente."""
    for name in EXTRA_FILES:
        if name in absent:
            continue
        path = root / name
        if not path.is_file() or path.is_symlink() or path.resolve() != root.resolve() / name:
            raise ValueError(f"Arquivo complementar ausente ou inseguro: {name}")
    try:
        _check_monitoring(root, snapshot_id)
        _check_regional(json.loads((root / REGIONAL_FILE).read_bytes()))
        for table, spec in inflation_detail.TABLES.items():
            data = inflation_detail.load_detail(root, table)
            if data["table"] != table or data["name"] != spec["name"]:
                raise ValueError(f"Tabela de inflação incompatível com {table}.json")
        focus.load_focus(root)
        treasury.load_treasury(root)
        ifdata.load_ifdata(root)
        for name, loader in zip(FILES, LOADERS.values(), strict=True):
            if name not in absent:
                loader(root)
    except (AttributeError, IndexError, KeyError, TypeError, OverflowError) as exc:
        raise ValueError("Estrutura inválida na base complementar do backup") from exc
