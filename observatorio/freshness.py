"""Prazos de acompanhamento da próxima referência, em dias de Brasília."""

from dataclasses import dataclass
from datetime import date, timedelta

import pandas as pd


FAMILIES = {29034, 29037}
# Mês da nota em relação ao último período disponível. A nota de crédito
# traz os indicadores das famílias com uma referência a menos.
NOTES = {
    "credit": (
        "Crédito",
        2,
        {
            20539,
            20540,
            20541,
            20579,
            20581,
            20612,
            20609,
            20550,
            20553,
            20544,
            20631,
            20632,
            20633,
            24439,
            24440,
            24441,
            20714,
            20715,
            20716,
            20740,
            20741,
            20742,
            20743,
            20783,
            20784,
            20785,
            21082,
            21083,
            21084,
            20622,
            25351,
        },
    ),
    "fiscal": ("Fiscal", 2, {13762, 4513, 5793, 5727, 5760}),
    "external": ("Setor externo", 2, {22708, 22709, 22707, 22701}),
    "ibc": ("IBC-Br", 3, {24363, 24364}),
}


@dataclass(frozen=True)
class ReleaseWindow:
    end: date
    deadline: date
    basis: str

    def age(self, today: date) -> int:
        return max(0, (today - self.end).days)

    def status(self, today: date) -> str:
        return "Acima do limite" if today > self.deadline else "Dentro do limite"


def _scheduled(calendar, group, month):
    """O calendário identifica o grupo e a data, não a referência da série."""
    if not isinstance(calendar, dict) or not isinstance(calendar.get(group), dict):
        return None
    key = str(month)
    try:
        when = date.fromisoformat(calendar[group].get(key, ""))
    except (ValueError, TypeError):
        return None
    return when if when.isoformat()[:7] == key else None


def release_window(latest, spec, calendar=None) -> ReleaseWindow:
    """Último dia sem alerta. Só considerar a última observação numérica."""
    period = pd.Period(latest, freq="Q" if spec.get("frequency") == "Q" else "M")
    end = period.end_time.date()
    code = spec["code"]
    if code == 432:
        # A coleta do primeiro dia do mês seguinte já inclui o mês fechado.
        return ReleaseWindow(end, (period + 2).start_time.date(), "Selic · mês fechado")
    if code in FAMILIES:
        limit = (period + 1).end_time.date() + timedelta(weeks=8)
        scheduled = _scheduled(calendar, "credit", period + 3)
        if scheduled and scheduled > limit:
            return ReleaseWindow(end, scheduled, "Agenda BCB · famílias")
        return ReleaseWindow(end, limit, "Famílias · 8 semanas")
    for group, (label, offset, codes) in NOTES.items():
        if code in codes:
            scheduled = _scheduled(calendar, group, period + offset)
            if scheduled:
                return ReleaseWindow(end, scheduled, f"Agenda BCB · {label}")
            break
    days = spec["max_lag_days"]
    return ReleaseWindow(end, end + timedelta(days=days), f"Catálogo · {days} dias")
