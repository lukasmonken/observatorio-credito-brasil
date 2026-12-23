import indicators from "../../observatorio/panorama.json" with { type: "json" };
import { amount, finite, monthDate, monthNumber, number, readable } from "./model.js";
import { monthlyTrend } from "./credit-context.js";
import { laborPeriod } from "./labor.js";
export { indicators };
export const defaultOverviewCode = 433;
const family = {
  page: "family", module: "Famílias e inadimplência", unit: "%", period: "month",
  source: "BCB / SGS", metric: "original",
};
export const overviewIndicators = [
  ...indicators,
  { ...family, code: 21084, label: "Inadimplência PF",
    description: "Parcela da carteira de pessoas físicas com pelo menos uma prestação em atraso há mais de 90 dias. A regra contábil mudou em janeiro de 2025." },
  { ...family, code: 29037, label: "Endividamento das famílias",
    description: "Saldo das dívidas com o sistema financeiro dividido pela renda dos últimos 12 meses. A relação pode cair se a renda crescer, mesmo com a dívida estável." },
  { ...family, code: 29034, label: "Comprometimento de renda",
    description: "Parcela da renda mensal destinada às prestações previstas. O Banco Central calcula uma média móvel de três meses com ajuste sazonal." },
];
export const familyIndicators = overviewIndicators.filter(item => item.page === "family");
export const creditIndicators = [
  indicators.find(item => item.code === 432),
  { code: 20714, label: "Juros médios de novas operações", unit: "% a.a.", page: "credit",
    metric: "original", period: "month", source: "BCB / SGS", description: "" },
  { code: 21082, label: "Inadimplência total", unit: "%", page: "credit",
    metric: "original", period: "month", source: "BCB / SGS", description: "" },
];
const cardLabels = {
  22109: "Variação trimestral do PIB",
  433: "IPCA em 12 meses",
  24369: "Desocupação",
  3698: "Dólar médio no mês",
  22707: "Saldo comercial de bens",
};

export function panoramaValue(row) {
  return finite(row.value) ? amount(row.value, row.unit, row.code === 3698 ? 4 : 2) : "Indisponível";
}
export function panoramaRows(rows, catalog, items = indicators) {
  return items.map(item => {
    const latest = rows.filter(r => r.code === item.code && finite(r.original))
      .sort((a,b) => a.date.localeCompare(b.date)).at(-1);
    return {...item, date:latest?.date ?? null, diff_pp:latest?.diff_pp,
      value:finite(latest?.[item.metric]) ? latest[item.metric] : null,
      source_url:catalog.find(s => s.code === item.code)?.source_url || ""};
  });
}

// Se a última pesquisa Focus veio depois do mês da série, a meta registrada nela
// é a vigente. A referência mensal continua em date, para gráficos e defasagens.
function currentTarget(row, focus) {
  const last = focus?.rows?.at(-1);
  if (!row.date || !last || !finite(last.initial_target) ||
      !(String(last.survey_date).slice(0, 7) > row.date.slice(0, 7))) return row;
  return { ...row, value: last.initial_target, asOf: last.survey_date, source: "BCB / Focus",
    description: "Meta definida pelo Copom, na data da última pesquisa Focus. Os gráficos usam o fim de cada mês." };
}

// Comparação neutra dos cartões sem seta. Exige a referência exata, sem pular lacunas.
const signed = (value, digits) => (Number(value.toFixed(digits)) > 0 ? "+" : "") + number(value, digits);
function comparisonText({ code, date, value, metric }, rows) {
  if (!finite(value)) return "";
  const before = months => {
    const past = rows.find(r => r.code === code && r.date === monthDate(monthNumber(date) - months))?.[metric];
    return finite(past) ? past : null;
  };
  const reference = months => referenceLabel(monthDate(monthNumber(date) - months), "month");
  if (code === 433 && before(1) !== null) return `ante ${number(before(1))}% em ${reference(1)}`;
  if (code === 3698 && before(1)) return signed((value / before(1) - 1) * 100, 1) + "% no mês";
  if (code === 24369 && before(12) !== null) return signed(value - before(12), 1) + " p.p. em um ano";
  if (code === 22707 && before(12) !== null) return `ante ${readable(before(12), "US$ milhões")} em ${reference(12)}`;
  if (code === 22109 && before(3) !== null) return `ante ${number(before(3))}% no trimestre anterior`;
  return "";
}

// A página estática e a interativa usam os mesmos valores e referências.
export function overviewRows(rows, catalog, focus, items = overviewIndicators) {
  const readings = panoramaRows(rows, catalog, items);
  // O BCB data o PIB no início do trimestre. A PNAD já usa o mês final.
  const periodEnd = row => row.date && (row.period === "quarter"
    ? monthDate(monthNumber(row.date) + 2) : row.date);
  const latest = readings.map(periodEnd).filter(Boolean).sort().at(-1);
  return readings.map(reading => {
    const row = reading.code === 432 ? currentTarget(reading, focus) : reading;
    const trend = !row.asOf && row.unit.startsWith("%") && row.metric === "original"
      ? monthlyTrend(row.code, row.diff_pp) : null;
    const end = periodEnd(row);
    const lag = end && monthNumber(latest) - monthNumber(end);
    const period = row.asOf ? "Vigente em " + row.asOf.split("-").reverse().join("/")
      : referenceLabel(row.date, row.period);
    return {
      ...row, end, cardLabel: cardLabels[row.code] || row.label,
      description: row.code === 432 && !row.asOf
        ? "Taxa básica de juros definida pelo Copom, em termos anuais. " + row.description
        : row.description,
      cardValue: !finite(row.value) ? "Indisponível"
        : [3698, 22707].includes(row.code) ? readable(row.value, row.unit)
        : panoramaValue(row),
      comparison: comparisonText(row, rows),
      period, cardPeriod: row.period === "rolling" && row.date ? laborPeriod(row.date) : period,
      gap: !lag ? "" : lag === 1 ? "1 mês antes" : lag + " meses antes",
      trend, change: !trend ? "" : !trend.value ? "Estável" : number(Math.abs(trend.value)) + " p.p.",
    };
  });
}
export function referenceLabel(date, kind) {
  if (!date) return "Sem referência disponível";
  if (kind === "quarter") return `${Math.ceil(Number(date.slice(5,7))/3)}º trimestre de ${date.slice(0,4)}`;
  if (kind === "rolling") return `Trimestre móvel: ${laborPeriod(date)}`;
  return `${date.slice(5,7)}/${date.slice(0,4)}`;
}
