import { finite } from "./model.js";

export const spans = [1, 3, 6, 12];

// Média dos últimos meses, com o mesmo peso para cada um. Faltando um mês, não há média.
// Juros ao ano são somados em taxa mensal e devolvidos ao ano, como em Juros por banco.
export function averageOf(values, months, yearly = false) {
  const list = values.slice(-months);
  if (list.length < months || !list.every(finite)) return null;
  if (months === 1) return list[0];
  if (!yearly) return list.reduce((a, b) => a + b, 0) / months;
  return 100 * ((list.reduce((t, v) => t + (1 + v / 100) ** (1 / 12), 0) / months) ** 12 - 1);
}

// Os 12 meses até `until`, em ordem. Um mês sem dado vira null e impede a média.
export function lastMonths(rows, until) {
  const byDate = new Map(rows.map(r => [r.date, r.original])), [year, month] = until.split("-").map(Number);
  return Array.from({ length: 12 }, (_, i) => byDate.get(new Date(Date.UTC(year, month - 12 + i, 1)).toISOString().slice(0, 10)) ?? null);
}

// `items`: [{ name, values, yearly }], com valores mensais seguidos até o mês de referência.
export function averagesTable({ el, note, table, number }, items, { period, first = "Nome", text, format = number }) {
  const rows = items.map(({ name, values, yearly }) => ({ name, ...Object.fromEntries(spans.map(n => ["m" + n, averageOf(values, n, yearly)])) }));
  const show = v => finite(v) ? format(v) : "—";
  return el("section", { class: "chart-wrap period-averages" }, el("h3", {}, "Médias por período · até " + period),
    el("div", { class: "jobs-table" }, table(rows, [["name", first], ...spans.map(n => ["m" + n, n === 1 ? "Último mês" : n + " meses", show])])),
    note(text + " Cada mês tem o mesmo peso."));
}
