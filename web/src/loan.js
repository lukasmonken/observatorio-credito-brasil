import { median } from "./bank-rates.js";
import { parseMoney } from "./calculator.js";
import { colors } from "./model.js";

// Só modalidades prefixadas pagas em parcelas. Rotativo, cheque especial e descontos têm outro cálculo.
const terms = [6, 12, 18, 24, 36, 48, 60, 72, 84, 96];
export const loanTypes = {
  personal: terms, payroll_inss: terms, payroll_public: terms, payroll_private: terms, vehicles: terms, goods: terms,
  card_installments: [3, 6, 12, 18, 24], capital_short: [3, 6, 9, 12], capital_long: terms.filter(n => n > 12),
};
const official = "https://www3.bcb.gov.br/CALCIDADAO/publico/exibirFormFinanciamentoPrestacoesFixas.do?method=exibirFormFinanciamentoPrestacoesFixas";
const day = value => value.split("-").reverse().join("/");

export function parseRate(text) {
  const clean = String(text ?? "").replace(/[%\s]/g, "").replace(",", ".");
  if (!/^\d{1,2}(\.\d{0,4})?$/.test(clean)) return null;
  const rate = Number(clean);
  return rate > 0 && rate <= 50 ? rate : null;
}

// Parcelas iguais no fim de cada mês, com a primeira um mês depois da contratação (tabela Price).
export function installment(value, rate, months) {
  const i = rate / 100;
  return i === 0 ? value / months : value * i / (1 - (1 + i) ** -months);
}

export function schedule(value, rate, months) {
  const payment = installment(value, rate, months);
  let balance = value;
  return Array.from({ length: months }, (_, j) => {
    const interest = balance * rate / 100, principal = payment - interest;
    balance = j === months - 1 ? 0 : balance - principal;
    return { n: j + 1, payment, interest, principal, balance };
  });
}

export function renderLoan({ main, data, el, note, select, textInput, state, metric, table, details,
  number, download, message, charts, collectionDate }) {
  const { products, banks, week, collected_at } = data.loan_rates;
  const available = Object.keys(loanTypes).map(id => products.find(p => p.id === id)).filter(Boolean);
  const typed = (key, label, initial) => {
    const field = textInput(key, label, initial);
    Object.assign(field.querySelector("input"), { inputMode: "decimal", autocomplete: "off", maxLength: 20 });
    return field;
  };
  const controls = el("div", { class: "filters" }, typed("loan-value", "Valor do empréstimo (R$)", "10.000,00"),
    select("loan-type", "Tipo de empréstimo", available.map(p => [p.id, p.name + (p.segment === "PJ" ? " · empresas" : "")]), "personal"));
  main.append(controls);
  const product = available.find(p => p.id === state["loan-type"]);
  controls.append(select("loan-months", "Parcelas", loanTypes[product.id].map(n => [n, n + " meses"]), loanTypes[product.id].includes(24) ? 24 : 12),
    typed("loan-rate", "Proposta recebida (% ao mês, opcional)", ""));
  const value = parseMoney(state["loan-value"]), months = Number(state["loan-months"]);
  if (value === null) {
    main.append(message("Informe um valor em reais maior que zero. Exemplo: 10.000,00.", "alert"));
    return;
  }
  const typedRate = state["loan-rate"].trim(), own = parseRate(typedRate);
  if (typedRate && own === null) {
    main.append(message("Informe a taxa da proposta em % ao mês, entre 0 e 50. Exemplo: 2,49.", "alert"));
    return;
  }

  const money = v => "R$ " + number(v);
  const cost = rate => {
    const payment = installment(value, rate, months);
    return { rate, payment, total: payment * months, interest: payment * months - value };
  };
  const rows = product.rows.map(([code, monthly]) => ({ code, name: banks[code], ...cost(monthly) }))
    .sort((a, b) => a.rate - b.rate || a.name.localeCompare(b.name, "pt-BR"));
  const middle = cost(median(rows.map(r => r.rate))), proposal = own === null ? null : cost(own);
  const summary = item => number(item.rate) + "% ao mês · Total: " + money(item.total);
  const cheaper = own === null ? 0 : rows.filter(r => r.rate < own).length;
  main.append(el("h3", {}, money(value) + " em " + months + " parcelas · " + product.name),
    el("div", { class: "kpis" },
      ...(proposal ? [metric("Parcela da proposta", money(proposal.payment), summary(proposal))] : []),
      metric("Parcela na taxa do meio", money(middle.payment), summary(middle)),
      metric("Juros na taxa do meio", money(middle.interest), number(100 * middle.interest / value, 0) + "% do valor emprestado")),
    ...(proposal ? [note(cheaper + " de " + rows.length + " instituições cobraram, em média, menos que a sua proposta no período. Em comparação com a taxa do meio, a proposta custa " +
      money(Math.abs(proposal.total - middle.total)) + (proposal.total >= middle.total ? " a mais" : " a menos") + " no total.")] : []),
    note("É uma simulação, não uma oferta. Usa a taxa média que cada instituição cobrou de " + day(week[0]) + " a " + day(week[1]) +
      ". A sua taxa pode ser bem diferente, conforme o perfil, o prazo e a garantia. Uma taxa muito baixa ou muito alta pode vir de poucas operações ou de promoções. A taxa do meio deixa metade das instituições acima e metade abaixo."),
    table(rows, [["name", "Instituição"], ["payment", "Parcela (R$)", number], ["rate", "Juros (% a.m.)", number],
      ["total", "Total pago (R$)", number], ["interest", "Juros pagos (R$)", number]]));

  const choices = [["middle", "Taxa do meio"], ...(proposal ? [["own", "Proposta recebida"]] : []), ...rows.map(r => [r.code, r.name])];
  main.append(el("div", { class: "filters" }, select("loan-bank", "Ver parcela por parcela", choices, "middle")));
  const picked = state["loan-bank"], name = choices.find(([key]) => key === picked)[1];
  const plan = schedule(value, picked === "middle" ? middle.rate : picked === "own" ? own : rows.find(r => r.code === picked).rate, months);
  const title = "Dívida que falta pagar · " + name, period = months + " parcelas";
  const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
  main.append(el("section", { class: "chart-wrap" }, el("h3", {}, title), plot,
    note("Saldo depois de cada parcela · Simulação com taxas do Banco Central · R$"),
    details("Ver parcelas em tabela", table(plan, [["n", "Parcela", v => number(v, 0)], ["payment", "Valor (R$)", number],
      ["interest", "Juros (R$)", number], ["principal", "Dívida paga (R$)", number], ["balance", "Falta pagar (R$)", number]]))));
  charts().then(c => c.drawLines(plot, [{ name: "Falta pagar", color: colors[0], unit: "R$", metric: "balance",
    rows: plan.map(r => ({ ...r, date: String(r.n), reference_period: "Parcela " + r.n })) }], ["R$"], {
    title, source: "Simulação com taxas do Banco Central", period, elapsedUnit: "Parcela", axisTitle: "Parcela", asOf: collectionDate(collected_at),
  })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("O gráfico não carregou. Consulte as parcelas em tabela.", "error"));
  });

  const headers = { bank: "Instituição", cnpj8: "CNPJ (8 dígitos)", product: "Tipo de empréstimo", value_brl: "Valor (R$)", months: "Parcelas",
    rate_pct_month: "Juros (% a.m.)", payment_brl: "Parcela (R$)", total_brl: "Total pago (R$)", interest_brl: "Juros pagos (R$)",
    start: "Início das taxas", end: "Fim das taxas", source: "Fonte" };
  const exported = [...(proposal ? [{ name: "Proposta recebida", code: "", ...proposal }] : []), { name: "Taxa do meio", code: "", ...middle }, ...rows]
    .map(r => ({ bank: r.name, cnpj8: r.code, product: product.name, value_brl: value, months, rate_pct_month: r.rate, payment_brl: r.payment,
      total_brl: r.total, interest_brl: r.interest, start: week[0], end: week[1], source: "Simulação com taxas do Banco Central do Brasil" }));
  const panel = details("Detalhes técnicos",
    note("As parcelas são iguais, e a primeira vence um mês depois da contratação. É a mesma conta da Calculadora do Cidadão, do Banco Central. Parcela = valor × taxa ÷ (1 − (1 + taxa)^−parcelas)."),
    note("Segundo o Banco Central, a taxa média inclui impostos e encargos da operação. Seguros, tarifas e serviços contratados junto podem aumentar o custo. Para comparar uma proposta, use o Custo Efetivo Total (CET) por mês, que a instituição deve informar."),
    note("A taxa média vale para todos os prazos da simulação. Na prática, ela muda com o prazo, e nem toda instituição oferece todas as opções."),
    note("Imóveis ficam fora porque são corrigidos pela TR e costumam ter parcelas que diminuem. Cartão rotativo e cheque especial não têm parcelas fixas."),
    el("div", { class: "actions" },
      el("a", { href: official, target: "_blank", rel: "noopener" }, "Calculadora do Cidadão"),
      el("a", { href: "https://www.bcb.gov.br/estatisticas/txjuros", target: "_blank", rel: "noopener" }, "Taxas no Banco Central")));
  panel.className = "technical-details";
  main.append(download("Baixar simulação · CSV", exported, "simulacao-emprestimo.csv", undefined, key => headers[key]), panel);
}
