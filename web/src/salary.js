import { correct, monthlyRates, parseMoney } from "./calculator.js";
import { toolKit } from "./tool-kit.js";

const indexes = [["188", "INPC"], ["433", "IPCA"]];

// Compara o salário de hoje com o antigo corrigido. Mesma regra de meses da Calculadora do Cidadão.
export function realChange(before, now, rates, start, end) {
  const rows = correct(before, rates, start, end), needed = rows.at(-1).value;
  return { rows, needed, inflation: rows.at(-1).accumulated, raise: 100 * (now / before - 1), real: 100 * (now / needed - 1) };
}

export function renderSalary(ui) {
  const { main, data, el, note, select, state, metric, table, details, number, month, series } = ui;
  const { typed, money, stop, plot, finish, links } = toolKit(ui);
  const known = Object.fromEntries(indexes.map(([code]) => [code, monthlyRates(Number(code), series.get(Number(code)) || [])]));
  const controls = el("div", { class: "filters" }, typed("salary-before", "Salário antigo (R$)", "2.500,00"), typed("salary-now", "Salário atual (R$)", "2.600,00"));
  main.append(controls);
  const period = el("div", { class: "filters" }, select("salary-index", "Inflação", indexes, "188"));
  main.append(period);
  const code = state["salary-index"], name = indexes.find(([key]) => key === code)[1], rates = known[code];
  const options = [...rates].reverse().map(r => [r.date, month(r.date)]);
  period.append(select("salarystart", "Recebia o salário antigo desde", options, rates.at(-12).date), select("salaryend", "Comparar até", options, rates.at(-1).date));
  const before = parseMoney(state["salary-before"]), now = parseMoney(state["salary-now"]), start = state.salarystart, end = state.salaryend;
  if (before === null || now === null) return stop("Informe os salários em reais. Exemplo: 2.500,00.");
  if (start > end) return stop("Escolha o mês inicial antes do final ou no mesmo mês.");

  const { rows, needed, inflation, raise, real } = realChange(before, now, rates, start, end), even = Math.abs(now - needed) < 0.005;
  const sign = v => (v > 0 ? "+" : "") + number(v) + "%", range = month(start) + " a " + month(end);
  main.append(el("h3", {}, even ? "O salário acompanhou a inflação" : now > needed ? "O salário subiu mais que a inflação" : "O salário perdeu para a inflação"),
    el("div", { class: "kpis" }, metric(even ? "Poder de compra" : now > needed ? "Ganho no poder de compra" : "Perda no poder de compra", sign(real), "Seu aumento foi de " + sign(raise)),
      metric("Salário que empataria", money(needed), name + " de " + sign(inflation) + " no período"),
      metric(now >= needed ? "Acima da inflação" : "Faltam por mês", money(Math.abs(now - needed)), now >= needed ? "Por mês" : "Para recuperar o que perdeu")));
  const { dates, series: wages, code: wageCode } = data.minimum_wage, wage = date => wages[wageCode][dates.indexOf(date)];
  const compared = indexes.filter(([key]) => known[key].at(-1).date >= end).map(([key, label]) => {
    const r = correct(before, known[key], start, end).at(-1);
    return { name: "Inflação (" + label + ")", change: r.accumulated, value: r.value };
  });
  if (wage(start) && wage(end)) compared.push({ name: "Salário mínimo", change: 100 * (wage(end) / wage(start) - 1), value: before * wage(end) / wage(start) });
  main.append(el("div", { class: "jobs-table" }, table([{ name: "Seu salário", change: raise, value: now }, ...compared],
    [["name", "Comparação"], ["change", "Variação (%)", number], ["value", "Resultado (R$)", number]])));
  main.append(note("O resultado é o salário antigo com a mesma variação."));
  if (rows.length > 1) plot({ title: "Quanto o salário antigo precisaria valer", period: range, caption: "BCB/SGS " + code + " · " + range + " · R$",
    lines: [["Salário corrigido pelo " + name, "value"], ["Salário atual", "now"]], rows: rows.map(r => ({ ...r, now })), source: "IBGE, distribuição pelo Banco Central", asOf: data.manifest.as_of,
    more: details("Ver mês a mês", table([...rows].reverse(), [["date", "Mês", month], ["rate", name + " no mês (%)", number], ["value", "Corrigido (R$)", number]])) });

  finish("salario-e-inflacao", { date: "Mês", index: "Índice", rate_pct: "No mês (%)", needed_brl: "Salário corrigido (R$)", current_brl: "Salário atual (R$)" },
    rows.map(r => ({ date: r.date, index: name, rate_pct: r.rate, needed_brl: r.value, current_brl: now })),
    "Entram as taxas do mês inicial e do mês final, como na Calculadora do Cidadão, do Banco Central. O salário informado deve ser antes dos descontos, nos dois casos.",
    "O INPC é o índice mais usado em acordos salariais. Ele acompanha famílias com renda de um a cinco salários mínimos. O IPCA é a inflação oficial.",
    "A inflação é a média do país. Os preços que você paga podem ter subido mais ou menos.",
    links(["Calculadora do Cidadão", "https://www3.bcb.gov.br/CALCIDADAO/publico/exibirFormCorrecaoValores.do?method=exibirFormCorrecaoValores"]));
}
