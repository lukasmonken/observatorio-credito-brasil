import { median } from "./bank-rates.js";
import { parseMoney } from "./calculator.js";
import { installment, loanTypes, parseRate } from "./loan.js";
import { parseCount, prepay } from "./prepay.js";
import { amount, payOff, toolKit } from "./tool-kit.js";

// Compara o contrato atual com o novo, no mesmo prazo e com a mesma parcela.
export function compareDebt(payment, rate, left, offer, costs = 0) {
  const balance = prepay(payment, rate, left, left).today, current = payment * left;
  const lower = installment(balance, offer, left), faster = payOff(balance, () => offer, payment, { limit: left });
  // Juros em que os dois contratos custam o mesmo no total.
  let low = 0, high = rate;
  for (let i = 0; i < 60; i++) {
    const middle = (low + high) / 2;
    if (installment(balance, middle, left) * left + costs < current) low = middle; else high = middle;
  }
  return { balance, current, even: installment(balance, 0, left) * left + costs > current ? null : low,
    lower: { payment: lower, count: left, total: lower * left + costs, saved: current - lower * left - costs },
    faster: offer <= rate && faster.months ? { payment, count: faster.months, total: faster.paid + costs, saved: current - faster.paid - costs } : null };
}

export function renderSwitch(ui) {
  const { main, data, el, note, select, state, metric, table, number } = ui;
  const { typed, money, stop, finish, links } = toolKit(ui);
  const { products, week } = data.loan_rates;
  const available = Object.keys(loanTypes).map(id => products.find(p => p.id === id)).filter(p => p?.segment === "PF" && p.id !== "card_installments");
  main.append(el("div", { class: "filters" }, typed("switch-payment", "Parcela atual (R$)", "500,00"), typed("switch-left", "Parcelas que faltam", "36"),
    typed("switch-rate", "Juros do contrato atual (% ao mês)", "4,00")),
  el("div", { class: "filters" }, select("switch-type", "Tipo de empréstimo", available.map(p => [p.id, p.name]), "payroll_private"),
    typed("switch-offer", "Juros do outro banco (% ao mês, opcional)", ""), typed("switch-costs", "Custos da troca (R$, opcional)", "")));
  const product = available.find(p => p.id === state["switch-type"]), rates = product.rows.map(r => r[1]);
  const payment = parseMoney(state["switch-payment"]), left = parseCount(state["switch-left"]), rate = parseRate(state["switch-rate"]);
  const typedOffer = state["switch-offer"].trim(), own = parseRate(typedOffer), costs = amount(state["switch-costs"]);
  if (payment === null || costs === null) return stop("Informe valores em reais. Exemplo: 500,00.");
  if (left === null) return stop("Informe as parcelas em números inteiros, de 1 a 480.");
  if (rate === null || (typedOffer && own === null)) return stop("Informe os juros em % ao mês, acima de 0 e até 50. Exemplo: 2,00.");

  const offer = own ?? median(rates), result = compareDebt(payment, rate, left, offer, costs), { lower, faster, balance, even } = result;
  const cheaper = rates.filter(r => r < rate).length, wins = lower.saved > 0.005;
  main.append(el("h3", {}, wins ? "A troca compensa" : "A troca não compensa"),
    el("div", { class: "kpis" }, metric("Dívida hoje", money(balance), "Valor que o outro banco assumiria"),
      metric("Nova parcela", money(lower.payment), "Em vez de " + money(payment) + ", no mesmo prazo"),
      metric(wins ? "Economia no total" : "Custo a mais no total", money(Math.abs(lower.saved)), "Com juros de " + number(offer) + "% ao mês")),
    note(own === null ? "Sem uma proposta, a conta usa " + number(offer) + "% ao mês, a taxa do meio em " + product.name + ". Digite a proposta que recebeu para ver o seu caso." : "Usa a proposta informada, de " + number(offer) + "% ao mês."),
    note(cheaper + " de " + rates.length + " instituições cobraram, em média, menos de " + number(rate) + "% ao mês em " + product.name + "." +
      (even === null ? " Os custos informados são maiores que todos os juros que faltam." : " A troca só compensa com juros abaixo de " + number(even) + "% ao mês.")));
  const rows = [{ name: "Atual", payment, count: left, total: result.current, saved: null }, { name: "Parcela menor", ...lower },
    ...(faster ? [{ name: "Mesma parcela", ...faster }] : [])];
  main.append(el("div", { class: "jobs-table" }, table(rows, [["name", "Opção"], ["payment", "Parcela (R$)", number], ["count", "Meses", v => number(v, 0)], ["saved", "Economia (R$)", number]])),
  note((faster ? "Manter a mesma parcela termina antes e economiza mais juros. A última parcela pode ser menor. " : "") + "Compare sempre o Custo Efetivo Total (CET). Seguros e serviços incluídos na proposta podem anular a economia."));

  finish("trocar-divida", { option: "Opção", payment_brl: "Parcela (R$)", count: "Parcelas", total_brl: "Total a pagar (R$)", saved_brl: "Economia (R$)", rate_pct_month: "Juros (% a.m.)" },
    rows.map((r, i) => ({ option: r.name, payment_brl: r.payment, count: r.count, total_brl: r.total, saved_brl: r.saved, rate_pct_month: i ? offer : rate })),
    "A dívida de hoje é o valor das parcelas que faltam, sem os juros que ainda não venceram. Supõe parcelas iguais e a próxima daqui a um mês.",
    "Na portabilidade de pessoas físicas, a nova operação não pode ter valor maior que a dívida nem prazo maior que o que falta. O custo de transferir o dinheiro entre os bancos não pode ser cobrado de você (Resolução CMN 5.057/2022).",
    "O banco atual pode fazer uma contraproposta. Você escolhe se aceita. Em imóveis, pode haver custos de cartório.",
    "Taxa média de " + week.map(d => d.split("-").reverse().join("/")).join(" a ") + ". Não vale para contratos corrigidos pela TR, pela Selic ou pela inflação.",
    links(["Taxas no Banco Central", "https://www.bcb.gov.br/estatisticas/txjuros"]));
}
