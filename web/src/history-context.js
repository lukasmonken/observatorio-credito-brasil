import { finite, monthNumber, number, amount, unit } from "./model.js";
import { accountingChange, hasAccountingChange } from "./credit-context.js";
import { laborPeriod } from "./labor.js";

const windows = [["1", "1 ano"], ["5", "5 anos"], ["10", "10 anos"], ["all", "Todo o período"]];
const lookback = { diff_pp: 1, diff12_pp: 12, ma3: 2 };

// O período já vem recortado pelo Explorador. A janela termina na referência
// final do gráfico, mesmo quando essa transformação não tem valor nela.
export function historicalContext(rows, code, metric, years = "10") {
  if (!rows.length) return null;
  const latest = rows.at(-1);
  const end = monthNumber(latest.date);
  const first = years === "all" ? -Infinity : end - 12 * Number(years) + 1;
  const cutoff = monthNumber(accountingChange.date);
  const restricted = hasAccountingChange(code) && end >= cutoff;
  const start = restricted ? Math.max(first, cutoff + (lookback[metric] || 0)) : first;
  const ytd = metric === "inflation_ytd" || metric === "sum_ytd";
  const sample = rows.filter(row => monthNumber(row.date) >= start &&
    (!ytd || row.date.slice(5, 7) === latest.date.slice(5, 7)) && finite(row[metric]));
  const n = sample.length;
  const stats = { latest, n, restricted, ytd, first: sample[0], percentile: null };
  if (sample.at(-1) !== latest || n < 2) return stats;
  let min = sample[0], max = sample[0], total = 0, below = 0, tied = 0;
  const current = latest[metric];
  for (const row of sample) {
    const value = row[metric];
    total += value;
    if (value <= min[metric]) min = row;
    if (value >= max[metric]) max = row;
    // Tratar como empate pequenas diferenças de arredondamento de ponto flutuante.
    if (Math.abs(value - current) <= 1e-12 * Math.max(1, Math.abs(value), Math.abs(current))) tied++;
    else if (value < current) below++;
  }
  return { ...stats, min, max, mean: total / n, below, tied, percentile: 100 * below / n };
}

export function historyPanel(page, spec, metric, rows, manifest, ui) {
  const { el, state, select, month, quarter, note } = ui;
  const key = page + "-window";
  const control = select(key, "Janela histórica", windows, "10");
  const stats = historicalContext(rows, spec.code, metric, state[key]);
  const label = el("summary", {}, "Contexto histórico");
  const panel = el("details", { class: "history-context" }, label);
  const header = el("div", { class: "context-header" }, control);
  panel.append(header);
  if (!stats) {
    panel.append(note("Sem observações no período."));
    return panel;
  }
  const { n, first, latest, mean, min, max, percentile, below, tied, restricted, ytd } = stats;
  const reference = spec.frequency === "Q" ? quarter :
    spec.reference_period === "trimestre móvel" ? laborPeriod : month;
  const fmt = value => amount(value, unit(spec, metric, manifest), spec.code === 3698 && metric === "original" ? 4 : 2);
  if (restricted) panel.append(note("A regra contábil mudou em janeiro de 2025. O resumo usa apenas dados calculados inteiramente sob a nova regra."));
  if (ytd) panel.append(note("Os acumulados no ano são comparados apenas com o mesmo mês de outros anos."));
  if (percentile === null) {
    label.append(el("span", {}, "Sem comparação em " + reference(latest.date)));
    panel.append(note(!finite(latest[metric]) ? "A transformação não tem valor na referência final."
      : "São necessárias pelo menos duas observações comparáveis. Amplie a janela ou o período do gráfico."));
    return panel;
  }
  const range = reference(first.date) + " a " + reference(latest.date);
  const rank = number(percentile, 1) + "%";
  const position = tied === n ? "igual em todas as referências" :
    below === 0 ? "menor valor da janela" : "acima de " + rank + " dos valores";
  label.append(el("span", {}, fmt(latest[metric]) + " em " + reference(latest.date) + " · " + position +
    " desde " + reference(first.date)));
  header.prepend(el("p", {}, range + " · " + n + " observações"));
  const item = (title, value, when) => el("div", {}, el("dt", {}, title), el("dd", {}, value), el("dd", { class: "context-caption" }, when));
  const ranking = item("Percentil histórico", number(percentile, 1), below + " de " + n + " abaixo");
  ranking.lastChild.append(el("meter", { min: 0, max: 100, value: percentile, "aria-label": "Percentil histórico" }));
  panel.append(el("dl", { class: "context-values" },
    item("Mínima", fmt(min[metric]), reference(min.date)),
    item("Média", fmt(mean), "Aritmética simples"),
    item("Máxima", fmt(max[metric]), reference(max.date)),
    ranking),
    note("O percentil conta a parcela de valores estritamente inferiores ao último, incluindo a referência final no total. " +
      "Há " + tied + (tied === 1 ? " ocorrência" : " ocorrências") + " do valor final. Em caso de empate nos extremos, mostramos a data mais recente."));
  if (metric === "original" && spec.unit === "R$ milhões")
    panel.append(note("Valores nominais em reais de cada época. A inflação afeta a comparação."));
  return panel;
}
