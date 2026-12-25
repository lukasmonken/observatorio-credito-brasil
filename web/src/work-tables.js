// Regras por ano. É o único arquivo a atualizar quando saem as portarias, em geral em janeiro.
// `pending` lista o que ainda repete o ano anterior; a tela avisa enquanto houver algum item.
const y2026 = {
  minimum: 1621,
  // Portaria Interministerial MPS/MF 13/2026: limite da faixa e alíquota, faixa a faixa.
  inss: [[1621, 7.5], [2902.84, 9], [4354.27, 12], [8475.55, 14]],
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
  unemployment: { first: 2222.17, second: 3703.99, cap: 2518.65 },
  pending: [],
};
export const tables = {
  2026: y2026,
  // Decreto 13.219/2026 (salário mínimo) e LC 238/2026 (limite do MEI).
  2027: { ...y2026, minimum: 1743, mei: { ...y2026.mei, limit: 110000 }, pending: ["INSS", "seguro-desemprego"] },
};

// Usa as regras do ano corrente ou, se ainda não existirem, as do último ano conhecido.
export function rulesFor(year) {
  const known = Object.keys(tables).map(Number).filter(y => y <= year);
  const used = known.length ? Math.max(...known) : Math.min(...Object.keys(tables).map(Number));
  return { ...tables[used], year: used, late: year > used };
}
