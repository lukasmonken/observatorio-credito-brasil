import { finite } from "./model.js";

// Recessões trimestrais do CODACE. O limite superior é o início da expansão.
export const recessions = [
  { start: "2014-04-01", end: "2017-01-01" },
  { start: "2020-01-01", end: "2020-07-01" },
];
export const cycleSource = "https://portalibre.fgv.br/codace";

// O estudo do BCB avalia a carteira total, de empresas e de pessoas físicas.
const arrears = new Set([21082, 21083, 21084]);
export const hasAccountingChange = code => arrears.has(code);
export const accountingChange = {
  date: "2025-01-01",
  label: "Mudança contábil · jan/2025",
  source: "https://www.bcb.gov.br/content/ri/relatorioinflacao/202509/rpm202509b6p.pdf",
};

export function coversAccountingChange(code, rows, metric) {
  if (!hasAccountingChange(code)) return false;
  const { date } = accountingChange;
  return rows.some(r => r.date < date && finite(r[metric]))
    && rows.some(r => r.date >= date && finite(r[metric]));
}

// O sentido da cor descreve a pressão das dívidas sobre as famílias.
// A meta Selic, por si só, não tem uma direção favorável.
const debtPressure = new Set([21084, 29037, 29034]);
export function monthlyTrend(code, change) {
  if (!finite(change)) return null;
  const direction = Math.abs(change) < 0.005 ? 0 : Math.sign(change);
  const tone = !direction || !debtPressure.has(code) ? "neutral"
    : direction > 0 ? "adverse" : "favorable";
  if (!direction) return { tone, arrow: "→", text: "Estável", value: 0 };
  return { tone, arrow: direction > 0 ? "↑" : "↓",
    text: direction > 0 ? "Alta" : "Queda", value: change };
}

// Meta contínua do Conselho Monetário Nacional para o IPCA em 12 meses.
export const inflationTarget = {
  start: "2025-01-01", center: 3, low: 1.5, high: 4.5,
  label: "Faixa: meta contínua de 3% para o IPCA, com intervalo de 1,5% a 4,5%, em vigor desde 01/2025",
  source: "https://www.bcb.gov.br/controleinflacao/metainflacao",
};
