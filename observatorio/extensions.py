"""Bases independentes disponíveis nos painéis temáticos e no backup."""

from observatorio.comex import load_comex
from observatorio.credit_detail import load_credit_detail
from observatorio.housing import load_housing

LOADERS = {"comex": load_comex, "credit_detail": load_credit_detail, "housing": load_housing}
FILES = tuple(f"data/extensions/{key}.json" for key in LOADERS)
