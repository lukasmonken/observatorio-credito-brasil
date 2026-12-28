import { indexes, monthlyRates, parseMoney } from "./calculator.js";
import { monthDate, monthNumber } from "./model.js";
import { toolKit } from "./tool-kit.js";

const shift = (date, n) => monthDate(monthNumber(date) + n);

// Acumulado dos 12 meses até o mês anterior ao reajuste. Null quando falta algum mês.
export function rentRate(rates, date) {
  const from = shift(date, -12), window = rates.filter(r => r.date >= from && r.date < date);
  return window.length === 12 ? 100 * (window.reduce((f, r) => f * (1 + r.rate / 100), 1) - 1) : null;
}

export function renderRent(ui) {
  const { main, data, el, note, select, state, metric, table, details, number, month, series } = ui;
  const { typed, money, stop, plot, finish, links } = toolKit(ui);
  const known = Object.fromEntries(indexes.map(([code]) => [code, monthlyRates(Number(code), series.get(Number(code)) || [])]));
  const controls = el("div", { class: "filters" }, typed("rent-value", "Aluguel atual (R$)", "1.500,00"), select("rent-index", "Índice do contrato", indexes, "433"));
  main.append(controls);
  const code = state["rent-index"], name = indexes.find(([key]) => key === code)[1], rates = known[code];
  const months = rates.slice(12).map(r => r.date).concat(shift(rates.at(-1).date, 1));
  controls.append(select("rent-month", "Mês do reajuste", [...months].reverse().map(d => [d, month(d)]), months.at(-1)), typed("rent-asked", "Aluguel pedido (R$, opcional)", ""));
  const value = parseMoney(state["rent-value"]), typedAsked = state["rent-asked"].trim(), asked = parseMoney(typedAsked), date = state["rent-month"];
  if (value === null || (typedAsked && asked === null)) return stop("Informe o aluguel em reais. Exemplo: 1.500,00.");

  const rate = rentRate(rates, date), next = Math.round(value * (100 + rate)) / 100, range = month(shift(date, -12)) + " a " + month(shift(date, -1)), sign = v => (v > 0 ? "+" : "") + number(v) + "%";
  main.append(el("h3", {}, "Reajuste em " + month(date) + " pelo " + name),
    el("div", { class: "kpis" }, metric("Novo aluguel", money(next), (rate < 0 ? "−" : "+") + money(Math.abs(next - value)) + " por mês"),
      metric("Reajuste", sign(rate), name + " de " + range),
      ...(asked === null ? [metric("Diferença em um ano", money(Math.round(Math.abs(next - value) * 100) * 12 / 100), rate < 0 ? "A menos em 12 meses" : "A mais em 12 meses")]
        : [metric("Aluguel pedido", money(asked), Math.abs(asked - next) < 0.005 ? "Igual ao do índice" : money(Math.abs(asked - next)) + (asked > next ? " acima" : " abaixo") + " do índice")])),
    ...(rate < 0 ? [note("O índice caiu no período. Muitos contratos mantêm o valor nesse caso. Veja se o seu prevê redução.")] : []),
    note("Vale o índice escrito no contrato. O reajuste só pode ser feito uma vez a cada 12 meses. Fora disso, um novo valor depende de acordo entre as partes."));
  main.append(el("div", { class: "jobs-table" }, table(indexes.map(([key, label]) => {
    const r = rentRate(known[key], date);
    return { label, rate: r, value: r === null ? null : value * (1 + r / 100) };
  }), [["label", "Índice"], ["rate", "Reajuste (%)", number], ["value", "Novo aluguel (R$)", number]])));

  const common = months.filter(d => indexes.every(([key]) => rentRate(known[key], d) !== null)).slice(-60);
  const rows = common.map(d => ({ date: d, ...Object.fromEntries(indexes.map(([key, label]) => [label, rentRate(known[key], d)])) }));
  const period = month(common[0]) + " a " + month(common.at(-1));
  plot({ title: "Reajuste de aluguel em cada mês", period, caption: "BCB/SGS 433, 188 e 189 · Acumulado nos 12 meses anteriores ao reajuste · %", unit: "%",
    lines: [["IPCA", "IPCA"], ["IGP-M", "IGP-M"]], rows, source: "IBGE e FGV, distribuição pelo Banco Central", asOf: data.manifest.as_of,
    more: details("Ver em tabela", table([...rows].reverse(), [["date", "Mês do reajuste", month], ...indexes.map(([, label]) => [label, label + " (%)", number])])) });

  finish("reajuste-de-aluguel", { date: "Mês do reajuste", index: "Índice", rate_pct: "Reajuste (%)", value_brl: "Novo aluguel (R$)" },
    indexes.map(([key, label]) => ({ key, label, r: rentRate(known[key], date) })).filter(x => x.r !== null).map(x => ({ date, index: x.label, rate_pct: x.r, value_brl: value * (1 + x.r / 100) })),
    "O reajuste acumula os 12 meses até o mês anterior ao aniversário do contrato. Um contrato que faz aniversário em maio usa de maio do ano anterior a abril. Alguns contratos usam o índice de dois meses antes. Confira o texto.",
    "A Lei 10.192/2001 proíbe reajuste por índice em prazo menor que um ano. A Lei do Inquilinato (8.245/1991) permite às partes combinar um novo valor a qualquer momento e pedir revisão judicial depois de três anos.",
    "Sem reajuste há mais de um ano, use a calculadora Corrigir um valor, com o mês do último reajuste e o mês anterior ao próximo.",
    links(["Calculadora do Cidadão", "https://www3.bcb.gov.br/CALCIDADAO/publico/exibirFormCorrecaoValores.do?method=exibirFormCorrecaoValores"]));
}
