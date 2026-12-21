import { amount, finite, monthNumber, number } from "./model.js";
import { coversAccountingChange, monthlyTrend } from "./credit-context.js";
import { laborPeriod } from "./labor.js";
import { referenceLabel } from "./panorama.js";

export function favoriteName(spec) {
  // Nos saldos por modalidade, o nome curto pode ser igual para PF e PJ.
  return spec.classification === "Estoque" && spec.modality !== "Agregado"
    ? spec.name : spec.short_name || spec.name;
}

function originalValue(spec, value) {
  if (spec.fiscal_basis) return amount(value, "% do PIB");
  if (spec.unit === "R$") return "R$ " + number(value);
  if (spec.unit === "R$/US$") return "R$ " + number(value, 4);
  if (spec.unit.endsWith("$ milhões")) return spec.unit.split(" ")[0] + " " + number(value) + " mi";
  if (spec.unit === "índice") return number(value) + " pontos";
  return amount(value, spec.unit);
}

function comparison(spec) {
  const { measure_type: type, frequency, seasonally_adjusted: adjusted } = spec;
  if (spec.reference_period === "trimestre móvel" || (type === "index" && !adjusted))
    return [12, type === "rate" ? "diff12_pp" : "yoy_pct"];
  if (frequency === "Q") return [3, "qoq_pct"];
  if (type === "rate") return [1, "diff_pp"];
  // Inflação mensal e saldos que admitem mudança de sinal usam diferença absoluta.
  if (type === "variation" || type === "balance") return [1, "difference"];
  return [1, "mom_pct"];
}

export function favoriteReading(spec, rows = []) {
  const latest = rows.findLast(row => finite(row.original));
  if (!spec || !latest) return null;
  const period = date => spec.reference_period === "trimestre móvel" ? laborPeriod(date)
    : referenceLabel(date, spec.frequency === "Q" ? "quarter" : "month");
  const reading = { value: originalValue(spec, latest.original), period: period(latest.date) };
  const [months, metric] = comparison(spec);
  const target = monthNumber(latest.date) - months;
  const previous = rows.findLast(row => monthNumber(row.date) === target);
  if (!finite(previous?.original) || coversAccountingChange(spec.code, [previous, latest], "original"))
    return reading;
  const change = metric === "difference" ? latest.original - previous.original : latest[metric];
  if (!finite(change)) return reading;
  const unit = metric.endsWith("_pct") ? "%" : spec.measure_type === "balance" ? spec.unit : "p.p.";
  const sign = change > 0 ? "+" : "";
  const digits = change && Math.abs(change) < 0.005 ? 4 : 2;
  return { ...reading, baseline: period(previous.date), change: sign + amount(change, unit, digits),
    tone: monthlyTrend(spec.code, change).tone };
}
