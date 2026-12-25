import { median } from "./bank-rates.js";
import { monthlyRates, parseMoney } from "./calculator.js";
import { colors, finite } from "./model.js";

const aggregate = "Índice FipeZAP";
// Imposto sobre o rendimento de aplicações com mais de dois anos.
const incomeTax = 0.15;
const monthly = annual => (1 + annual / 100) ** (1 / 12) - 1;

// Aceita "10,5", "10.5" e "10,5%". Zero é válido.
export function parsePercent(text, max = 50) {
  const clean = String(text ?? "").replace(/[%\s]/g, "").replace(",", ".");
  return /^\d{1,2}(\.\d{0,4})?$/.test(clean) && Number(clean) <= max ? Number(clean) : null;
}

// Taxa anual equivalente a uma sequência de taxas mensais.
export const yearly = rates => 100 * (rates.reduce((f, r) => f * (1 + r / 100), 1) ** (12 / rates.length) - 1);

// Contrato corrigido pela TR. SAC: a dívida paga por mês é igual. Price: a parcela só muda com a TR.
export function financing(value, rate, tr, months, system) {
  const i = monthly(rate), correction = monthly(tr), rows = [];
  let balance = value;
  for (let n = 1; n <= months; n++) {
    const owed = balance * (1 + correction), left = months - n + 1;
    const payment = system === "price" ? (i ? owed * i / (1 - (1 + i) ** -left) : owed / left) : owed / left + owed * i;
    balance = n === months ? 0 : owed * (1 + i) - payment;
    rows.push({ n, payment, balance });
  }
  return rows;
}

// As duas famílias gastam o mesmo por mês. Quem gasta menos com a moradia investe a diferença.
// Os patrimônios saem em reais de hoje, um por ano.
export function compareHome({ price, down, rent, years, system, rate, tr, inflation, growth, invest, costs, upkeep, fees }) {
  const loan = financing(price - down, rate, tr, 12 * years, system);
  const appreciation = monthly(growth), yields = monthly(invest);
  const entry = down + price * costs / 100;
  const buyer = { value: 0, paid: 0 }, tenant = { value: entry, paid: entry };
  const net = fund => fund.value - Math.max(0, fund.value - fund.paid) * incomeTax;
  let house = price, prices = 1;
  const timeline = [];
  for (const { n, payment, balance } of loan) {
    house *= 1 + appreciation;
    const gap = payment + fees * prices + house * upkeep / 1200 - rent * prices;
    for (const [fund, extra] of [[tenant, Math.max(gap, 0)], [buyer, Math.max(-gap, 0)]]) {
      fund.value = fund.value * (1 + yields) + extra;
      fund.paid += extra;
    }
    if (n % 12) continue;
    // Aluguel e seguros mudam uma vez por ano, pela inflação.
    prices *= 1 + inflation / 100;
    timeline.push({ year: n / 12, buy: (house - balance + net(buyer)) / prices, rent: net(tenant) / prices });
  }
  return { loan, timeline, entry };
}

// Aluguel em que os dois patrimônios empatam no ano escolhido.
export function breakEvenRent(inputs, horizon) {
  const lead = rent => { const { buy, rent: other } = compareHome({ ...inputs, rent }).timeline[horizon - 1]; return buy - other; };
  let low = 0, high = inputs.price * 0.1;
  if (lead(low) > 0 || lead(high) < 0) return null;
  for (let step = 0; step < 40; step++) {
    const middle = (low + high) / 2;
    if (lead(middle) < 0) low = middle; else high = middle;
  }
  return (low + high) / 2;
}

// Trechos de anos em que comprar fica à frente, como [[8, 30]].
export function aheadYears(timeline) {
  const spans = [];
  for (const { year, buy, rent } of timeline) {
    if (buy <= rent) continue;
    if (spans.at(-1)?.[1] === year - 1) spans.at(-1)[1] = year; else spans.push([year, year]);
  }
  return spans;
}

let premisesOpen = false;

export function renderHome({ main, data, el, note, select, textInput, state, metric, table, details,
  number, month, download, message, charts, series, collectionDate }) {
  const { sale, rent: rents } = data.home_base.prices, { savings, bank_rates: bankRates } = data;
  const typed = (key, label, initial) => {
    const field = textInput(key, label, initial);
    Object.assign(field.querySelector("input"), { inputMode: "decimal", autocomplete: "off", maxLength: 20 });
    return field;
  };
  const latest = rows => rows.findLast(row => finite(row[1]));
  const cities = Object.keys(rents).filter(c => sale[c] && latest(sale[c]) && latest(rents[c]))
    .sort((a, b) => (b === aggregate) - (a === aggregate) || a.localeCompare(b, "pt-BR"));
  const products = ["home_market", "home_regulated"].map(id => bankRates.products.find(p => p.id === id));

  // Médias de dez anos: a comparação é longa e um único ano distorceria o resultado.
  const window = savings.dates.slice(-120), ipca = new Map(monthlyRates(433, series.get(433) || []).map(r => [r.date, r.rate]));
  const known = window.map(d => ipca.get(d)).filter(finite);
  const base = {
    inflation: yearly(known), invest: yearly(savings.series[savings.codes.cdi].slice(-120)),
    // Pela regra antiga, a poupança rende 0,5% ao mês mais a TR.
    tr: yearly(savings.series[savings.codes.savings_old].slice(-120).map(r => 100 * ((1 + r / 100) / 1.005 - 1))),
  };

  const years = [10, 15, 20, 25, 30, 35];
  main.append(el("div", { class: "filters" }, typed("home-price", "Valor do imóvel (R$)", "500.000,00"),
    typed("home-down", "Entrada (R$)", "100.000,00"), typed("home-rent", "Aluguel de um imóvel parecido (R$, opcional)", ""),
    select("home-city", "Cidade para estimar o aluguel", cities.map(c => [c, c === aggregate ? "Conjunto das cidades" : c]), aggregate)));
  const controls = el("div", { class: "filters" }, select("home-years", "Prazo do financiamento", years.map(y => [y, y + " anos"]), 30),
    select("home-system", "Tipo de parcela", [["sac", "SAC · diminui com o tempo"], ["price", "Price · quase fixa"]], "sac"),
    select("home-product", "Taxa de referência", products.map(p => [p.id, p.id === "home_market" ? "Mercado" : "Regulada (SFH)"]), "home_market"),
    typed("home-rate", "Juros da proposta (% ao ano, opcional)", ""));
  main.append(controls);
  const term = Number(state["home-years"]);
  controls.append(select("home-horizon", "Comparar depois de", [5, 10, 15, 20, 25, 30, 35].filter(y => y <= term).map(y => [y, y + " anos"]), 10));
  const premises = details("Mudar as premissas", el("div", { class: "filters" },
    typed("home-inflation", "Inflação e reajuste do aluguel (% ao ano)", number(base.inflation)),
    select("home-growth", "Valorização do imóvel", [["-2", "2 pontos abaixo da inflação"], ["-1", "1 ponto abaixo"], ["0", "Igual à inflação"], ["1", "1 ponto acima"], ["2", "2 pontos acima da inflação"]], "0"),
    typed("home-invest", "Rendimento de quem investe (% ao ano)", number(base.invest)),
    typed("home-tr", "TR (% ao ano)", number(base.tr)),
    typed("home-costs", "Imposto e cartório na compra (% do imóvel)", "5,00"),
    typed("home-upkeep", "Manutenção (% do imóvel ao ano)", "0,50"),
    typed("home-fees", "Seguros e tarifas do contrato (R$ por mês)", "100,00")));
  premises.open = premisesOpen;
  // O evento "toggle" chega depois do clique; uma digitação imediata refaria a tela com o painel fechado.
  premises.querySelector("summary").addEventListener("click", () => { premisesOpen = !premises.open; });
  main.append(premises);

  const optional = (key, parse) => state[key].trim() ? parse(state[key]) : undefined;
  const amount = text => /^0+([.,]0*)?$/.test(text.trim()) ? 0 : parseMoney(text);
  const price = parseMoney(state["home-price"]), down = amount(state["home-down"]), ownRent = optional("home-rent", parseMoney), ownRate = optional("home-rate", parsePercent);
  const percents = Object.fromEntries(["inflation", "invest", "tr", "costs", "upkeep"].map(k => [k, parsePercent(state["home-" + k])]));
  const fees = amount(state["home-fees"]);
  const fail = text => main.append(message(text, "alert"));
  if (price === null || down === null || ownRent === null || fees === null) return fail("Informe valores em reais. Exemplo: 500.000,00.");
  if (down > price) return fail("A entrada não pode ser maior que o valor do imóvel.");
  if (ownRate === null || ownRate === 0 || Object.values(percents).includes(null)) return fail("Informe as taxas em % ao ano, de 0 a 50. Exemplo: 11,50. Os juros da proposta precisam ser maiores que zero.");

  const product = products.find(p => p.id === state["home-product"]), middle = median(product.rows.map(r => r[2]));
  const city = state["home-city"], saleNow = latest(sale[city]), rentNow = latest(rents[city]);
  const estimate = price * rentNow[1] / saleNow[1], rent = ownRent ?? estimate, rate = ownRate ?? middle;
  const horizon = Number(state["home-horizon"]), offset = Number(state["home-growth"]);
  const inputs = { price, down, rent, years: term, system: state["home-system"], rate, fees, ...percents, growth: percents.inflation + offset };
  const { loan, timeline, entry } = compareHome(inputs), at = timeline[horizon - 1];
  const money = v => "R$ " + number(v, 0), cents = v => "R$ " + number(v);
  const place = city === aggregate ? "conjunto das cidades" : city;
  const leader = ({ buy, rent: other }) => buy > other ? "Comprar" : "Alugar e investir";
  const scenarios = [["Abaixo da inflação", -2], ["Igual à inflação", 0], ["Acima da inflação", 2]].map(([name, points]) => {
    const result = compareHome({ ...inputs, growth: percents.inflation + points }).timeline[horizon - 1];
    return { name: name + (points ? " (" + (points > 0 ? "+" : "−") + Math.abs(points) + " p.p.)" : ""), buy: result.buy, rent: result.rent, gap: Math.abs(result.buy - result.rent), leader: leader(result) };
  });
  const same = scenarios.every(s => s.leader === scenarios[0].leader), even = breakEvenRent(inputs, horizon);
  main.append(el("h3", {}, "Depois de " + horizon + " anos, em reais de hoje"),
    el("div", { class: "kpis" },
      metric("Patrimônio de quem compra", money(at.buy), "Imóvel menos a dívida, mais o que investiu"),
      metric("Patrimônio de quem aluga", money(at.rent), "Entrada e diferença mensal investidas"),
      metric("Aluguel que empata", even === null ? "—" : cents(even), even === null ? "Não há empate com estas premissas" : "Acima disso, comprar fica à frente")),
    note((same ? "Nos três cenários abaixo, " + (scenarios[0].leader === "Comprar" ? "comprar" : "alugar e investir") + " fica à frente." : "A resposta muda conforme a valorização do imóvel, que ninguém sabe prever.") +
      " A conta usa aluguel de " + cents(rent) + (ownRent === undefined ? ", estimado pelos anúncios do FipeZAP (" + place + ", " + month(rentNow[0]) + ")" : "") + " e juros de " + number(rate) + "% ao ano mais a TR" +
      (ownRate === undefined ? ", a taxa do meio dos bancos em " + month(bankRates.month) : "") + "."),
    el("div", { class: "jobs-table" }, table(scenarios, [["name", "Valorização do imóvel"], ["leader", "Fica à frente"], ["buy", "Quem compra (R$)", v => number(v, 0)], ["rent", "Quem aluga (R$)", v => number(v, 0)],
      ["gap", "Diferença (R$)", v => number(v, 0)]])),
    note("É uma simulação, não uma recomendação. Só vale se quem aluga investir de verdade a entrada e a diferença de todos os meses. Não entram a segurança de ter casa própria nem a facilidade de se mudar."));

  const spans = aheadYears(timeline), title = "Patrimônio ano a ano", period = term + " anos";
  const spanText = !spans.length ? "Com estas premissas, comprar não fica à frente em nenhum ano do prazo."
    : "Com estas premissas, comprar fica à frente " + spans.map(([a, b]) => b === term ? (a === 1 ? "em todos os anos" : "a partir do ano " + a) : a === b ? "no ano " + a : "do ano " + a + " ao " + b).join(" e ") + ".";
  const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
  main.append(el("section", { class: "chart-wrap" }, el("h3", {}, title), plot, note(spanText + " Valores em reais de hoje, já sem o imposto sobre o rendimento · R$"),
    details("Ver ano a ano", table(timeline, [["year", "Ano", v => number(v, 0)], ["buy", "Quem compra (R$)", v => number(v, 0)], ["rent", "Quem aluga (R$)", v => number(v, 0)]]))));
  charts().then(c => c.drawLines(plot, [["Quem compra", "buy"], ["Quem aluga e investe", "rent"]].map(([name, key], i) => ({
    name, color: colors[i], unit: "R$", metric: key, rows: timeline.map(r => ({ ...r, date: String(r.year), reference_period: "Ano " + r.year })) })), ["R$"], {
    title: "Financiar ou alugar · " + money(price), source: "Simulação com dados do Banco Central, IBGE e FipeZAP", period, elapsedUnit: "Ano", axisTitle: "Anos", asOf: collectionDate(savings.collected_at),
  })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("O gráfico não carregou. Consulte a tabela ano a ano.", "error"));
  });

  const cost = value => {
    const rows = value === down ? loan : financing(price - value, rate, percents.tr, 12 * term, inputs.system);
    const total = rows.reduce((sum, r) => sum + r.payment, 0);
    return { down: value, share: 100 * value / price, financed: price - value, first: rows[0].payment + (value < price ? fees : 0), last: rows.at(-1).payment, total, interest: total - (price - value) };
  };
  const chosen = cost(down);
  const options = [...new Set([20, 30, 40, 50].map(p => price * p / 100).concat(down))].sort((a, b) => a - b).map(cost);
  main.append(el("h3", {}, down < price ? "Financiamento de " + money(price - down) + " em " + term + " anos" : "Compra à vista"),
    ...(down < price ? [el("div", { class: "kpis" },
      metric("Primeira parcela", cents(chosen.first), "Com seguros e tarifas de " + cents(fees)),
      metric("Última parcela", cents(chosen.last), "Sem seguros, com a correção pela TR"),
      metric("Juros e correção", money(chosen.interest), number(100 * chosen.interest / chosen.financed, 0) + "% do valor financiado"))] : []),
    note("Na compra, é preciso ter " + money(entry) + ": a entrada mais imposto e cartório." + (down < price * 0.2 ? " Os bancos costumam exigir entrada de pelo menos 20%." : "")),
    el("div", { class: "jobs-table" }, table(options.map(o => ({ ...o, name: number(o.share, 0) + "% · " + money(o.down), income: o.first / 0.3 })), [["name", "Entrada"],
      ["first", "Primeira parcela (R$)", v => number(v, 0)], ["interest", "Juros e correção (R$)", v => number(v, 0)], ["income", "Renda para a parcela ser 30% (R$)", v => number(v, 0)]])));

  const headers = { year: "Ano", buy_brl: "Patrimônio de quem compra (R$ de hoje)", rent_brl: "Patrimônio de quem aluga (R$ de hoje)", price_brl: "Imóvel (R$)", down_brl: "Entrada (R$)",
    monthly_rent_brl: "Aluguel inicial (R$)", rate_pct_year: "Juros (% a.a.)", tr_pct_year: "TR (% a.a.)", inflation_pct_year: "Inflação (% a.a.)", growth_pct_year: "Valorização do imóvel (% a.a.)",
    invest_pct_year: "Rendimento do investimento (% a.a.)", costs_pct: "Custos na compra (%)", upkeep_pct_year: "Manutenção (% a.a.)", fees_brl: "Seguros e tarifas (R$ por mês)", system: "Tipo de parcela" };
  const exported = timeline.map(r => ({ year: r.year, buy_brl: r.buy, rent_brl: r.rent, price_brl: price, down_brl: down, monthly_rent_brl: rent, rate_pct_year: rate, tr_pct_year: percents.tr,
    inflation_pct_year: percents.inflation, growth_pct_year: inputs.growth, invest_pct_year: percents.invest, costs_pct: percents.costs, upkeep_pct_year: percents.upkeep, fees_brl: fees, system: inputs.system.toUpperCase() }));
  const panel = details("Detalhes técnicos",
    note("As duas famílias gastam o mesmo por mês. Quem aluga investe a entrada, o imposto e o cartório que não pagou e, em cada mês, a diferença entre o custo de comprar e o aluguel. Quando comprar fica mais barato por mês, quem investe a diferença é quem comprou."),
    note("Inflação, rendimento e TR partem da média dos últimos dez anos, de " + month(window[0]) + " a " + month(window.at(-1)) + ": IPCA, CDI e TR. A TR vem do rendimento da poupança pela regra antiga, que é de 0,5% ao mês mais a TR. O futuro pode ser bem diferente."),
    note("Aluguel e seguros mudam uma vez por ano, pela inflação. O rendimento paga 15% de imposto, a alíquota de aplicações com mais de dois anos. Aportes recentes pagariam um pouco mais."),
    note("A TR corrige a dívida todo mês. No SAC, a parte da dívida paga por mês é igual e a parcela diminui. Na Price, a parcela só muda com a TR. Contratos pelo IPCA ou com taxa fixa têm outra conta."),
    note("Imposto e cartório, manutenção e seguros são exemplos, porque mudam por cidade, imóvel e idade. Confira e altere. IPTU e condomínio ficam fora, porque em geral quem aluga também paga."),
    note("Não entram FGTS, amortização antecipada, custos de vender o imóvel nem imposto sobre o ganho na venda. O aluguel estimado compara preços anunciados por metro quadrado, que podem diferir dos preços fechados."),
    el("div", { class: "actions" }, el("a", { href: "https://www.bcb.gov.br/estatisticas/txjuros", target: "_blank", rel: "noopener" }, "Taxas no Banco Central"),
      el("a", { href: "https://www.fipe.org.br/pt-br/indices/fipezap/", target: "_blank", rel: "noopener" }, "Índice FipeZAP")));
  panel.className = "technical-details";
  main.append(download("Baixar simulação · CSV", exported, "financiar-ou-alugar.csv", undefined, key => headers[key]), panel);
}
