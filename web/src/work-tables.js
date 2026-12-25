// Regras de partida, de 2026. A cada ano, o salário mínimo vem da coleta, e as faixas do INSS e do
// seguro-desemprego sobem pelo INPC do ano anterior, como fazem as portarias publicadas em janeiro.
const base = {
  minimum: 1621,
  // Portaria Interministerial MPS/MF 13/2026: limite da faixa e alíquota, faixa a faixa.
  inss: [[1621, 7.5], [2902.84, 9], [4354.27, 12], [8475.55, 14]],
  unemployment: { first: 2222.17, second: 3703.99, cap: 2518.65 },
  // Receita Federal, tributação de 2026: limite, alíquota e parcela a deduzir.
  income: [[2428.8, 0, 0], [2826.65, 7.5, 182.16], [3751.05, 15, 394.16], [4664.68, 22.5, 675.49], [Infinity, 27.5, 908.73]],
  simplified: 607.2,
  // Lei 15.270/2025: zera o imposto até 5.000 e diminui até 7.350.
  relief: { full: 5000, amount: 312.89, end: 7350, base: 978.62, slope: 0.133145 },
  mei: { limit: 81000, rate: 5, services: 5 },
  // LC 123/2006: receita em 12 meses, alíquota e parcela a deduzir.
  simples: {
    three: [[180000, 6, 0], [360000, 11.2, 9360], [720000, 13.5, 17640]],
    five: [[180000, 15.5, 0], [360000, 18, 4500], [720000, 19.5, 9900]],
  },
};
const first = 2026;
// Valores já definidos em lei ou decreto. LC 238/2026 (MEI) e Decreto 13.219/2026 (salário mínimo).
const decreed = { 2027: 1743 }, meiLimits = { 2027: 110000, 2028: 140000 };
// Imposto de renda, Simples e MEI só mudam por lei. Último ano em que foram conferidos.
export const lawsChecked = 2027;

const cents = value => Math.round(value * 100 + 1e-6) / 100;

// INPC de janeiro a dezembro, com duas casas, como nas portarias. Nulo se faltar algum mês.
export function yearInflation(rates, year) {
  const months = rates.filter(r => r.date.startsWith(year + "-"));
  return months.length === 12 ? cents(100 * (months.reduce((f, r) => f * (1 + r.rate / 100), 1) - 1)) : null;
}

export function adjust(rules, inflation, minimum) {
  const up = value => cents(value * (1 + Math.max(0, inflation) / 100)), { first: a, second, cap } = rules.unemployment;
  return { inss: rules.inss.map(([limit, rate], i) => [i ? up(limit) : minimum, rate]),
    unemployment: { first: up(a), second: up(second), cap: up(cap) } };
}

// `inpc` são as taxas mensais; `wages`, pares de mês e salário mínimo. `pending` diz o que ainda repete o ano anterior.
export function rulesFor(year, inpc = [], wages = []) {
  let rules = { ...base, year: first, pending: [], estimated: false };
  for (let y = first + 1; y <= year; y++) {
    const minimum = wages.findLast(([date]) => date.startsWith(y + "-"))?.[1] ?? decreed[y], inflation = yearInflation(inpc, y - 1);
    const pending = [...(minimum ? [] : ["salário mínimo"]), ...(inflation === null ? ["INSS", "seguro-desemprego"] : [])];
    rules = { ...rules, year: y, pending, minimum: minimum ?? rules.minimum, mei: { ...rules.mei, limit: meiLimits[y] ?? rules.mei.limit } };
    if (inflation !== null) rules = { ...rules, ...adjust(rules, inflation, rules.minimum), estimated: true };
  }
  return { ...rules, lawsOld: year > lawsChecked };
}
