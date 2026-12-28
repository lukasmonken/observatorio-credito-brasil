"""Bases independentes disponíveis nos painéis temáticos e no backup."""

from observatorio.bank_fees import load_bank_fees
from observatorio.bank_rates import load_bank_rates
from observatorio.bank_rates_history import load_bank_rates_history
from observatorio.comex import load_comex
from observatorio.credit_detail import load_credit_detail
from observatorio.credit_states import load_credit_states
from observatorio.exchange_rates import load_exchange_rates
from observatorio.housing import load_housing
from observatorio.ibge_calendar import load_ibge_calendar
from observatorio.informality import load_informality
from observatorio.jobs import load_jobs
from observatorio.minimum_wage import load_minimum_wage
from observatorio.pix import load_pix
from observatorio.public_accounts import load_public_accounts
from observatorio.savings import load_savings
from observatorio.sector_credit import load_sector_credit
from observatorio.state_gdp import load_state_gdp
from observatorio.state_income import load_state_income
from observatorio.state_retail import load_state_retail
from observatorio.treasury_direct import load_treasury_direct
from observatorio.world import load_world

LOADERS = {"bank_rates": load_bank_rates, "comex": load_comex, "credit_detail": load_credit_detail,
           "credit_states": load_credit_states, "housing": load_housing, "jobs": load_jobs,
           "informality": load_informality, "savings": load_savings,
           "ibge_calendar": load_ibge_calendar, "sector_credit": load_sector_credit,
           "world": load_world, "minimum_wage": load_minimum_wage,
           "state_income": load_state_income, "exchange_rates": load_exchange_rates,
           "bank_rates_history": load_bank_rates_history, "state_gdp": load_state_gdp,
           "treasury_direct": load_treasury_direct, "pix": load_pix, "bank_fees": load_bank_fees,
           "state_retail": load_state_retail, "public_accounts": load_public_accounts}
FILES = tuple(f"data/extensions/{key}.json" for key in LOADERS)
# Cópias de segurança feitas antes desta base não trazem nem o arquivo nem o código que a lê.
ADDED = {"data/extensions/bank_rates.json": "observatorio/bank_rates.py",
         "data/extensions/credit_states.json": "observatorio/credit_states.py",
         "data/extensions/jobs.json": "observatorio/jobs.py",
         "data/extensions/informality.json": "observatorio/informality.py",
         "data/extensions/savings.json": "observatorio/savings.py",
         "data/extensions/ibge_calendar.json": "observatorio/ibge_calendar.py",
         "data/extensions/sector_credit.json": "observatorio/sector_credit.py",
         "data/extensions/world.json": "observatorio/world.py",
         "data/extensions/minimum_wage.json": "observatorio/minimum_wage.py",
         "data/extensions/state_income.json": "observatorio/state_income.py",
         "data/extensions/exchange_rates.json": "observatorio/exchange_rates.py",
         "data/extensions/bank_rates_history.json": "observatorio/bank_rates_history.py",
         "data/extensions/state_gdp.json": "observatorio/state_gdp.py",
         "data/extensions/treasury_direct.json": "observatorio/treasury_direct.py",
         "data/extensions/pix.json": "observatorio/pix.py",
         "data/extensions/bank_fees.json": "observatorio/bank_fees.py",
         "data/extensions/state_retail.json": "observatorio/state_retail.py",
         "data/extensions/public_accounts.json": "observatorio/public_accounts.py"}
