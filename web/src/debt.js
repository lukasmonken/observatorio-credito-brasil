import { median } from "./bank-rates.js";
import { parseMoney } from "./calculator.js";
import { parseRate } from "./loan.js";
import { payOff, span, toolKit } from "./tool-kit.js";

// Teto do cheque especial de pessoas físicas (Resolução CMN 4.765/2019).
const overdraftCap = 8;

// Cartão: o rotativo dura até a fatura seguinte; depois vale a taxa do parcelado.
// Os juros somados não passam do valor da dívida (Lei 14.690/2023).
export const debtRules = (type, value, first, later) => ({
  rate: n => type === "card" && n > 1 ? later : first,
  cap: type === "card" ? value : Infinity,
});

// Menor pagamento mensal, em centavos, que quita a dívida no prazo pela mesma conta da simulação.
export function paymentFor(value, rate, months, options) {
  let low = 0, high = Math.ceil(value * (100 + rate(1)));
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (payOff(value, rate, middle / 100, { ...options, limit: months }).months) high = middle; else low = middle;
  }
  return high / 100;
}

export function renderDebt(ui) {
  const { main, data, el, note, select, state, metric, table, details, number, collectionDate } = ui;
  const { typed, money, stop, plot, finish, links } = toolKit(ui);
  const { products, week, collected_at } = data.loan_rates;
  const middle = id => median(products.find(p => p.id === id).rows.map(r => r[1]));
  main.append(el("div", { class: "filters" }, select("debt-type", "Tipo de dívida", [["card", "Cartão"], ["overdraft", "Cheque especial"]], "card"),
    typed("debt-value", "Quanto deve hoje (R$)", "3.000,00"), typed("debt-payment", "Quanto paga por mês (R$)", "400,00"),
    typed("debt-rate", "Seus juros (% ao mês, opcional)", "")));
  const card = state["debt-type"] === "card", typedRate = state["debt-rate"].trim(), own = parseRate(typedRate);
  const value = parseMoney(state["debt-value"]), payment = parseMoney(state["debt-payment"]);
  if (value === null || payment === null) return stop("Informe a dívida e o pagamento em reais, com valores maiores que zero. Exemplo: 400,00.");
  if (typedRate && own === null) return stop("Informe os juros em % ao mês, acima de 0 e até 50. Exemplo: 12,50.");

  const first = own ?? middle(card ? "card_revolving" : "overdraft"), later = own ?? (card ? middle("card_installments") : first);
  const { rate, cap } = debtRules(state["debt-type"], value, first, later);
  const pay = amount => ({ payment: amount, ...payOff(value, rate, amount, { cap }) });
  const chosen = pay(payment), idle = payOff(value, rate, 0, { cap, limit: 24 }).rows, year = idle[12].balance;
  const loan = middle("personal"), swap = payOff(value, () => loan, payment);
  // Sem quitar em 50 anos, a dívida só não acaba se o pagamento não vencer os juros. No cartão, os juros têm teto.
  const ends = card || payment > value * first / 100, never = ends ? "Mais de 50 anos" : "Não quita";
  const used = own !== null || !card ? number(first) + "% ao mês" : number(first) + "% no primeiro mês e " + number(later) + "% nos seguintes";
  main.append(el("h3", {}, "Dívida de " + money(value) + " no " + (card ? "cartão" : "cheque especial")),
    el("div", { class: "kpis" },
      metric("Pagando " + money(payment) + " por mês", chosen.months ? span(chosen.months) : never, chosen.months ? "Tempo para quitar" : ends ? "O pagamento é baixo para esta dívida" : "O pagamento não cobre os juros"),
      metric("Juros pagos", chosen.months ? money(chosen.interest) : "—", chosen.months ? number(100 * chosen.interest / value, 0) + "% do valor da dívida" : ends ? "Aumente o pagamento para ver o total" : "A dívida não termina"),
      metric("Sem pagar nada por 1 ano", money(year), number(year / value, 1) + " vezes a dívida de hoje")),
    ...(chosen.months ? [] : [note("Para quitar em 12 meses, seria preciso pagar cerca de " + money(paymentFor(value, rate, 12, { cap })) + " por mês.")]),
    note("Conta com juros de " + used + (own === null ? ", a taxa do meio entre as instituições." : ", a taxa informada.") + " Não inclui novas compras, multa por atraso nem outras tarifas."),
    ...(own > overdraftCap && !card ? [note("O limite legal do cheque especial é de 8% ao mês para pessoas físicas e MEI. Confira a taxa no extrato.")] : []));

  const options = [1, 1.25, 1.5, 2, 3].map(k => pay(payment * k));
  main.append(el("div", { class: "jobs-table" }, table(options.map(o => ({ payment: number(o.payment), time: o.months ? span(o.months) : never,
    interest: o.months ? o.interest : null, total: o.months ? o.paid : null })),
  [["payment", "Por mês (R$)"], ["time", "Tempo para quitar"], ["interest", "Juros (R$)", number], ["total", "Total pago (R$)", number]])));

  const cheaper = swap.months && (!chosen.months || swap.interest < chosen.interest);
  main.append(el("h3", {}, "Trocar por um empréstimo mais barato"),
    note(cheaper ? "Com um empréstimo pessoal na taxa do meio, de " + number(loan) + "% ao mês, e o mesmo pagamento, a dívida acabaria em " + span(swap.months) + ", com " + money(swap.interest) + " de juros" +
      (chosen.months ? ": " + money(chosen.interest - swap.interest) + " a menos." : ".")
      : "Um empréstimo pessoal na taxa do meio, de " + number(loan) + "% ao mês, não reduziria os juros neste caso."),
    note("A taxa oferecida a cada pessoa muda com o perfil. O consignado costuma ser mais barato."));

  const horizon = Math.min(24, Math.max(12, chosen.months || 24)), line = Array.from({ length: horizon + 1 }, (_, n) => ({
    n, date: String(n), reference_period: "Mês " + n, paying: chosen.rows[n]?.balance ?? 0, idle: idle[n].balance }));
  plot({ title: "Tamanho da dívida", period: "Primeiros " + horizon + " meses", caption: "Simulação com taxas do Banco Central · R$", unit: "R$",
    lines: [["Pagando " + money(payment), "paying"], ["Sem pagar nada", "idle"]], rows: line.slice(1), source: "Simulação com taxas do Banco Central",
    elapsedUnit: "Mês", axisTitle: "Meses", asOf: collectionDate(collected_at),
    more: details("Ver mês a mês", table(line, [["n", "Mês", v => number(v, 0)], ["paying", "Pagando (R$)", number], ["idle", "Sem pagar (R$)", number]])) });

  finish("divida", { month: "Mês", balance_brl: "Falta pagar (R$)", interest_brl: "Juros acumulados (R$)", paid_brl: "Total pago (R$)", rate_pct_month: "Juros (% a.m.)" },
    chosen.rows.map(r => ({ month: r.n, balance_brl: r.balance, interest_brl: r.interest, paid_brl: r.paid, rate_pct_month: r.n ? rate(r.n) : null })),
    "Todo mês a dívida recebe os juros e depois o pagamento. O primeiro pagamento é daqui a um mês.",
    card ? "No cartão, o rotativo vale até a fatura seguinte. Depois, a dívida passa para o parcelamento, com outra taxa. Se você informar os seus juros, eles valem para todos os meses."
      : "No cheque especial, a taxa vale enquanto a conta estiver no negativo. Desde 2020, ela não pode passar de 8% ao mês para pessoas físicas e MEI (Resolução CMN 4.765/2019).",
    ...(card ? ["Desde janeiro de 2024, a soma dos juros e encargos do rotativo e do parcelamento da fatura não pode passar do valor original da dívida (Lei 14.690/2023). A conta para de somar juros nesse ponto."] : []),
    "As taxas do meio são de " + week.map(d => d.split("-").reverse().join("/")).join(" a ") + ". Metade das instituições cobra mais e metade cobra menos.",
    links(["Taxas no Banco Central", "https://www.bcb.gov.br/estatisticas/txjuros"]));
}
