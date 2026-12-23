"""Bases independentes disponíveis nos painéis temáticos e no backup."""

from observatorio.bank_rates import load_bank_rates
from observatorio.comex import load_comex
from observatorio.credit_detail import load_credit_detail
from observatorio.housing import load_housing

LOADERS = {"bank_rates": load_bank_rates, "comex": load_comex, "credit_detail": load_credit_detail, "housing": load_housing}
FILES = tuple(f"data/extensions/{key}.json" for key in LOADERS)
# Cópias de segurança feitas antes desta base não trazem nem o arquivo nem o código que a lê.
ADDED = {"data/extensions/bank_rates.json": "observatorio/bank_rates.py"}
