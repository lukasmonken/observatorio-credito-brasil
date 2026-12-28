import { parseMoney } from "./calculator.js";
import { average, growth } from "./goal.js";
import { parseCount } from "./prepay.js";
import { cdiShare } from "./savings.js";
import { toolKit } from "./tool-kit.js";

const shares = [80, 90, 95, 100, 105, 110, 115, 120];

// Quanto precisa estar aplicado hoje para pagar todas as parcelas. `first` é o mês da primeira: 0 ou 1.
export function heldToday(total, count, rate, first, taxed = true) {
  let today = 0;
  for (let n = first; n < first + count; n++) today += total / count / (n ? growth(rate, n, taxed) : 1);
  return today;
}

// Juros mensais escondidos no preço parcelado. Zero quando o total não passa do preço à vista.
export function hiddenRate(price, total, count, first) {
  if (total <= price || (first === 0 && count === 1) || (first === 0 && total / count >= price)) return total <= price ? 0 : null;
  let low = 0, high = 1000;
  for (let i = 0; i < 80; i++) {
    const middle = (low + high) / 2;
    if (heldToday(total, count, middle, first, false) > price) low = middle; else high = middle;
  }
  return low;
}

export function renderCash(ui) {
  const { main, data, el, note, select, state, metric, table, number, month } = ui;
  const { typed, money, stop, finish } = toolKit(ui);
  const { dates, codes, series } = data.goal_rates;
  main.append(el("div", { class: "filters" }, typed("cash-price", "Preço à vista (R$)", "1.900,00"), typed("cash-total", "Total parcelado (R$)", "2.000,00"),
    typed("cash-count", "Número de parcelas", "10")),
  el("div", { class: "filters" }, select("cash-first", "Primeira parcela", [["1", "Em um mês"], ["0", "Na compra"]], "1"),
    select("cash-share", "Dinheiro aplicado a", shares.map(s => [s, s + "% do CDI"]), 100)));
  const price = parseMoney(state["cash-price"]), total = parseMoney(state["cash-total"]), count = parseCount(state["cash-count"]);
  if (price === null || total === null) return stop("Informe os preços em reais. Exemplo: 1.900,00.");
  if (count === null) return stop("Informe as parcelas em números inteiros, de 1 a 480.");

  const first = Number(state["cash-first"]), share = Number(state["cash-share"]);
  const rate = average(series[codes.cdi].slice(-12).map(r => cdiShare(r, share)));
  const today = heldToday(total, count, rate, first), gap = today - price, hidden = hiddenRate(price, total, count, first);
  const discount = 100 * (1 - price / total), needed = n => 100 * (1 - heldToday(total, n, rate, first) / total);
  const parts = count + (count === 1 ? " parcela" : " parcelas") + " de " + money(total / count);
  main.append(el("h3", {}, Math.abs(gap) < 0.005 ? "Dá no mesmo" : gap > 0 ? "Pagar à vista sai mais barato" : "Parcelar e deixar o dinheiro rendendo sai mais barato"),
    el("div", { class: "kpis" }, metric("À vista", money(price), discount > 0 ? "Desconto de " + number(discount, 1) + "%" : "Sem desconto"),
      metric("Parcelado, em dinheiro de hoje", money(today), parts),
      metric("Diferença hoje", money(Math.abs(gap)), Math.abs(gap) < 0.005 ? "Nenhuma" : gap > 0 ? "A favor de pagar à vista" : "A favor de parcelar")),
    note("Com " + money(today) + " aplicados hoje, daria para pagar todas as parcelas. Por isso, o desconto à vista só compensa a partir de " + number(needed(count), 1) + "%."),
    ...(hidden === null || hidden > 0 ? [note(hidden === null ? "O parcelamento cobra mais do que o preço à vista logo no início." : "O preço parcelado esconde juros de " + number(hidden) + "% ao mês. A aplicação rende " + number(rate) + "% ao mês, antes do imposto.")] : []),
    note("Só vale para quem já tem o dinheiro e vai mesmo deixá-lo aplicado. Sem o dinheiro, compare os juros do parcelamento com os de um empréstimo."));
  const steps = [...new Set([2, 3, 4, 6, 10, 12, 18, 24, count])].sort((a, b) => a - b).map(n => ({ n, needed: needed(n), price: heldToday(total, n, rate, first) }));
  main.append(el("h3", {}, "Desconto mínimo para pagar à vista"), el("div", { class: "jobs-table" }, table(steps.map(s => ({ ...s, n: s.n + (s.n === 1 ? " parcela" : " parcelas") })), [["n", "Parcelamento"],
    ["needed", "Desconto (%)", v => number(v, 1)], ["price", "Preço à vista que empata (R$)", number]])));

  finish("a-vista-ou-parcelado", { count: "Parcelas", total_brl: "Total parcelado (R$)", minimum_discount_pct: "Desconto mínimo (%)", even_price_brl: "Preço à vista que empata (R$)", rate_pct_month: "Rendimento usado (% a.m.)" },
    steps.map(s => ({ count: s.n, total_brl: total, minimum_discount_pct: s.needed, even_price_brl: s.price, rate_pct_month: rate })),
    "O dinheiro da compra fica em um CDB, e cada parcela é paga com um resgate no mês do vencimento. O rendimento já tem o imposto de renda descontado, de 22,5% a 15% conforme o prazo.",
    "O rendimento é a média de " + month(dates.at(-12)) + " a " + month(dates.at(-1)) + ": " + number(rate, 4) + "% ao mês, antes do imposto. Os juros futuros podem ser diferentes.",
    "Pontos, milhas e o risco de atrasar a fatura não entram na conta.");
}
