import { monthlyRates, parseMoney } from "./calculator.js";
import { parseRate } from "./loan.js";
import { taxRate } from "./savings.js";
import { toolKit } from "./tool-kit.js";
import { choose, dataset, impliedInflation, rateText, titleId, titleName } from "./treasury-direct.js";
import { shareHash } from "./share.js";

// Taxa da B3, em % ao ano. No Tesouro Selic, os primeiros R$ 10 mil são isentos.
const custody = 0.2, exempt = 10000;
const simple = ["Tesouro Selic", "Tesouro Prefixado", "Tesouro IPCA+"];

// Valor no vencimento de um título que paga tudo no fim.
export function holdToMaturity(title, value, { selic, ipca }, today) {
  const days = Math.round((Date.parse(title.maturity) - Date.parse(today)) / 864e5), years = days / 365.25;
  const own = (1 + title.buy_rate / 100) ** years;
  // O prefixado paga R$ 1.000 por título. Nos outros, a taxa se soma à Selic ou ao IPCA informados.
  const growth = title.kind === "Tesouro Prefixado" ? 1000 / title.buy_price
    : own * (1 + (title.kind === "Tesouro Selic" ? selic : ipca) / 100) ** years;
  const gross = value * growth, gain = gross - value, rate = taxRate(days), tax = Math.max(0, gain) * rate / 100;
  const steps = Math.max(1, Math.round(years * 12)), free = title.kind === "Tesouro Selic" ? exempt : 0;
  let fee = 0;
  for (let i = 0; i < steps; i++) fee += Math.max(0, value * growth ** ((i + 0.5) / steps) - free) * custody / 100 * years / steps;
  const net = gross - tax - fee, prices = (1 + ipca / 100) ** years;
  return { days, years, gross, rate, tax, fee, net, real: net / prices, yearly: 100 * ((net / value) ** (1 / years) - 1),
    yearlyReal: 100 * ((net / prices / value) ** (1 / years) - 1) };
}

export function renderBonds(ui) {
  const { main, data, el, note, select, state, metric, table, number, series, month } = ui;
  const { typed, money, stop, finish, links } = toolKit(ui);
  const base = data.treasury_direct, day = d => d.split("-").reverse().join("/");
  const titles = choose(base.titles, "offered", "main").filter(t => simple.includes(t.kind));
  const target = (series.get(432) || []).findLast(r => Number.isFinite(r.original));
  const year = monthlyRates(433, series.get(433) || []).slice(-12), past = 100 * (year.reduce((f, r) => f * (1 + r.rate / 100), 1) - 1);
  const first = titles.find(t => t.kind === "Tesouro IPCA+");
  main.append(el("div", { class: "filters" }, typed("bonds-value", "Valor investido hoje (R$)", "1.000,00"), select("bonds-title", "Título", titles.map(t => [titleId(t), titleName(t)]), titleId(first))),
    el("div", { class: "filters" }, typed("bonds-selic", "Selic média até lá (% ao ano)", number(target.original)), typed("bonds-ipca", "Inflação média até lá (% ao ano)", number(past))));
  const value = parseMoney(state["bonds-value"]), selic = parseRate(state["bonds-selic"].trim()), ipca = parseRate(state["bonds-ipca"].trim());
  if (value === null) return stop("Informe um valor em reais maior que zero. Exemplo: 1.000,00.");
  if (selic === null || ipca === null) return stop("Informe a Selic e a inflação em porcentagem ao ano, maiores que zero e até 50. Exemplo: 10,50.");

  const rows = titles.map(t => ({ t, name: titleName(t), maturity: day(t.maturity), ...holdToMaturity(t, value, { selic, ipca }, base.date) }));
  const me = rows.find(r => titleId(r.t) === state["bonds-title"]) ?? rows.find(r => r.t === first);
  main.append(el("h3", {}, me.name + " · até " + me.maturity),
    el("div", { class: "kpis" }, metric("Você recebe no vencimento", money(me.net), "Após imposto e custódia"),
      metric("Em dinheiro de hoje", money(me.real), "Descontada a inflação de " + number(ipca) + "% ao ano"),
      metric("Rendimento líquido", number(me.yearly) + "% ao ano", (me.yearlyReal < 0 ? number(-me.yearlyReal) + "% abaixo da inflação" : number(me.yearlyReal) + "% acima da inflação"))),
    note("O título paga " + rateText(me.t, me.t.buy_rate, number) + " ao ano, taxa de " + day(base.date) + ". Do valor bruto de " + money(me.gross) + ", saem " + money(me.tax) + " de imposto e " + money(me.fee) + " de custódia."),
    note(me.t.kind === "Tesouro Prefixado" ? "No prefixado, o valor bruto é conhecido desde a compra. A inflação só muda quanto ele vale em dinheiro de hoje."
      : "O resultado depende da " + (me.t.kind === "Tesouro Selic" ? "Selic" : "inflação") + " que você informou. Ninguém sabe qual será. Teste valores maiores e menores."));
  const implied = impliedInflation(me.t, base.titles);
  if (implied) main.append(note("Inflação implícita: " + number(implied.value) + "% ao ano. Se a inflação média ficar abaixo disso, este prefixado rende mais que o " + titleName(implied.pair) + ". Se ficar acima, rende menos."));
  main.append(el("h3", {}, "Os títulos lado a lado"), el("div", { class: "jobs-table" }, table(rows, [["name", "Título"],
    ["net", "Recebe (R$)", number], ["yearly", "Por ano (%)", number], ["yearlyReal", "Acima da inflação (%)", number]])),
  note("Valores após imposto e custódia. Os prazos são diferentes. Compare o rendimento ao ano, não o valor final. O melhor resultado depende da Selic e da inflação informadas."),
  el("div", { class: "actions" }, el("a", { class: "text-link", href: shareHash("inflation", { "inflation-view": "direct" }) }, "Ver taxas e preços do Tesouro Direto")));

  finish("tesouro-direto-simulacao", { title: "Título", maturity: "Vencimento", value_brl: "Investido (R$)", rate_pct: "Taxa do título (% a.a.)", selic_pct: "Selic usada (% a.a.)", ipca_pct: "Inflação usada (% a.a.)",
    gross_brl: "Valor bruto (R$)", tax_brl: "Imposto (R$)", fee_brl: "Custódia (R$)", net_brl: "Valor líquido (R$)", net_pct: "Líquido ao ano (%)", real_pct: "Líquido acima da inflação (% a.a.)" },
    rows.map(r => ({ title: r.name, maturity: r.t.maturity, value_brl: value, rate_pct: r.t.buy_rate, selic_pct: selic, ipca_pct: ipca, gross_brl: r.gross, tax_brl: r.tax, fee_brl: r.fee, net_brl: r.net, net_pct: r.yearly, real_pct: r.yearlyReal })),
    "A Selic sugerida é a meta de " + month(target.date) + ". A inflação sugerida é o IPCA dos 12 meses até " + month(year.at(-1).date) + ". Você pode trocar as duas.",
    "Imposto sobre o rendimento, conforme o prazo: 22,5% até 180 dias, 20% de 181 a 360, 17,5% de 361 a 720 e 15% acima de 720.",
    "Custódia da B3: 0,20% ao ano sobre o valor do título. No Tesouro Selic, os primeiros R$ 10 mil por CPF são isentos. A conta considera só este investimento. Se você já tem Tesouro Selic, a taxa pode ser maior. Taxas da corretora não entram.",
    "O prazo é contado em dias corridos. O mercado conta dias úteis, então o resultado do Tesouro Selic e do IPCA+ é aproximado.",
    "A simulação vale para quem fica até o vencimento. Quem vende antes recebe o preço do dia, que pode ser menor do que o investido.",
    "Ficam fora os títulos com juros semestrais, o Renda+ e o Educa+, que pagam em parcelas, e o Tesouro Reserva, sem preço no arquivo público.",
    links(["Tesouro Transparente · Taxas e preços", dataset], ["B3 · Tarifas do Tesouro Direto", "https://www.b3.com.br/pt_br/produtos-e-servicos/tarifas/tarifas-de-tesouro-direto/"]));
}
