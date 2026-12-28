import { monthlyRates, parseMoney } from "./calculator.js";
import { parseRate } from "./loan.js";
import { taxRate } from "./savings.js";
import { shareHash } from "./share.js";
import { toolKit } from "./tool-kit.js";
import { dataset, rateText, titleName } from "./treasury-direct.js";

// Meses de pagamento de cada título, a partir de janeiro, sempre no dia 15.
export const payments = { "Tesouro Educa+": 60, "Tesouro Renda+": 240 };
// Até quantos salários mínimos por mês não há custódia para quem não resgata antes.
const freeWages = { "Tesouro Educa+": 4, "Tesouro Renda+": 6 };

// Valor de referência dos títulos de inflação: R$ 1.000 em 15/07/2000, corrigidos pelo IPCA.
export const reference = rates => rates.filter(r => r.date >= "2000-07-01").reduce((v, r) => v * (1 + r.rate / 100), 1000);

// Parcelas de um título em dinheiro de hoje. O imposto incide sobre o rendimento de cada uma.
export function installments(title, base, ipca, today) {
  const n = payments[title.kind], last = Number(title.maturity.slice(0, 4)), first = last - n / 12 + 1, gross = base / n, cost = title.buy_price / n;
  const net = Array.from({ length: n }, (_, k) => {
    const day = (first + Math.floor(k / 12)) + "-" + String(k % 12 + 1).padStart(2, "0") + "-15", days = Math.round((Date.parse(day) - Date.parse(today)) / 864e5);
    return gross - taxRate(days) / 100 * Math.max(0, gross - cost / (1 + ipca / 100) ** (days / 365.25));
  });
  return { title, first, last, price: title.buy_price, gross, net, least: Math.min(...net) };
}

// O mesmo título comprado aos poucos, com R$ 1 de hoje por mês durante `months` meses. Sem mudança na taxa,
// o preço sobe com ela, além da inflação. Cada compra tem seu prazo e seu imposto.
export function gradual(title, base, ipca, today, months) {
  const [year, month, day] = today.split("-").map(Number), whole = installments(title, base, ipca, today);
  const net = Array(whole.net.length).fill(0);
  let amount = 0;
  for (let m = 0; m < months; m++) {
    const price = title.buy_price * (1 + title.buy_rate / 100) ** (m / 12), when = new Date(Date.UTC(year, month - 1 + m, Math.min(day, 28))).toISOString().slice(0, 10);
    installments({ ...title, buy_price: price }, base, ipca, when).net.forEach((v, k) => { net[k] += v / price; });
    amount += 1 / price;
  }
  return { ...whole, price: 1, amount, gross: whole.gross * amount, net, least: Math.min(...net) };
}
// Um depósito por mês, do mês da coleta até novembro do último ano, antes do primeiro pagamento em janeiro.
export const deposits = (today, year) => 12 * (year - Number(today.slice(0, 4))) + 12 - Number(today.slice(5, 7));

// Escolhe os títulos que cobrem todos os anos. `even` evita anos com dois títulos antes de olhar o preço.
export function ladder(items, from, until, even) {
  const best = new Map([[from, { extra: 0, cost: 0, list: [] }]]);
  const better = (a, b) => !b || (even && a.extra !== b.extra ? a.extra < b.extra : a.cost < b.cost - 1e-9);
  let chosen = null;
  for (let year = from; year <= until; year++) {
    const now = best.get(year);
    if (!now) continue;
    for (const item of items) {
      if (item.first > year || item.last < year || item.first < from) continue;
      const next = { cost: now.cost + item.price / item.least, extra: now.extra + year - item.first + Math.max(0, item.last - until), list: [...now.list, item] };
      if (item.last >= until) { if (better(next, chosen)) chosen = next; }
      else if (better(next, best.get(item.last + 1))) best.set(item.last + 1, next);
    }
  }
  return chosen;
}

// Renda líquida média por mês em cada ano, em dinheiro de hoje, para a renda mínima `target`.
export function yearlyIncome(list, target) {
  const from = Math.min(...list.map(i => i.first)), to = Math.max(...list.map(i => i.last));
  return Array.from({ length: to - from + 1 }, (_, k) => {
    const year = from + k, paying = list.filter(i => i.first <= year && i.last >= year);
    const total = paying.reduce((t, i) => t + target / i.least * i.net.slice(12 * (year - i.first), 12 * (year - i.first) + 12).reduce((a, b) => a + b, 0) / 12, 0);
    return { year, income: total, titles: paying.length, names: paying.map(i => titleName(i.title).replace("Tesouro ", "")).join(" e ") };
  });
}

const ranges = years => years.reduce((list, y) => {
  if (list.length && list.at(-1)[1] === y - 1) list.at(-1)[1] = y; else list.push([y, y]);
  return list;
}, []).map(([a, b]) => a === b ? String(a) : a + " a " + b).join(", ");

export function renderIncome(ui) {
  const { main, data, el, note, select, state, metric, table, details, number, series, month, textInput, collectionDate } = ui;
  const { typed, money, stop, plot, finish, links } = toolKit(ui);
  const source = data.treasury_direct, day = d => d.split("-").reverse().join("/"), wage = data.minimum_wage.series[data.minimum_wage.code].at(-1);
  const titles = source.titles.filter(t => t.offered && payments[t.kind]);
  const rates = monthlyRates(433, series.get(433) || []), past = 100 * (rates.slice(-12).reduce((f, r) => f * (1 + r.rate / 100), 1) - 1);
  const firsts = [...new Set(titles.map(t => Number(t.maturity.slice(0, 4)) - payments[t.kind] / 12 + 1))].sort((a, b) => a - b);
  if (!firsts.length) return stop("O Tesouro não tem Educa+ nem Renda+ à venda nesta coleta.");
  const end = Math.max(...titles.map(t => Number(t.maturity.slice(0, 4))));
  const whole = v => number(v, 0);
  main.append(el("div", { class: "filters" }, select("income-mode", "Quero saber", [["cost", "Quanto investir hoje"], ["income", "Que renda terei investindo hoje"], ["save", "Quanto guardar por mês"], ["saved", "Que renda terei guardando por mês"]], "cost")));
  const monthly = ["save", "saved"].includes(state["income-mode"]), given = ["income", "saved"].includes(state["income-mode"]);
  main.lastChild.append(typed("income-value", !given ? "Renda por mês (R$ de hoje)" : monthly ? "Valor para guardar por mês (R$)" : "Valor para investir hoje (R$)", "1.000,00"));
  main.append(el("div", { class: "filters" }, select("income-from", "Receber a partir de", firsts, firsts.find(y => y >= Number(source.date.slice(0, 4)) + 10) ?? firsts[0])));
  const from = Number(state["income-from"]);
  main.lastChild.append(select("income-until", "Até o ano de", Array.from({ length: end - from + 1 }, (_, i) => end - i), end),
    select("income-plan", "Combinação", [["cheap", "Mais barata"], ["even", "Menos anos em dobro"]], "cheap"));
  if (monthly) {
    const limits = Array.from({ length: Math.max(0, from - Number(source.date.slice(0, 4))) }, (_, i) => from - 1 - i).filter(y => deposits(source.date, y) > 0);
    if (!limits.length) return stop("Para guardar por mês, escolha um ano mais distante para começar a receber.");
    main.append(el("div", { class: "filters" }, select("income-stop", "Guardar até o ano de", limits, limits[0])));
  }
  const age = textInput("income-age", "Sua idade hoje (opcional)", "");
  Object.assign(age.querySelector("input"), { inputMode: "numeric", autocomplete: "off", maxLength: 3 });
  main.append(el("div", { class: "filters" }, age, typed("income-ipca", "Inflação média até lá (% ao ano)", number(past))));

  const value = parseMoney(state["income-value"]), ipca = parseRate(state["income-ipca"].trim()), years = state["income-age"].trim();
  if (value === null) return stop("Informe um valor em reais maior que zero. Exemplo: 1.000,00.");
  if (ipca === null) return stop("Informe a inflação em porcentagem ao ano, maior que zero e até 50. Exemplo: 4,50.");
  if (years && (!/^\d{1,3}$/.test(years) || Number(years) > 110)) return stop("Informe a idade em anos completos, até 110, ou deixe em branco.");
  const base = reference(rates), months = monthly ? deposits(source.date, Number(state["income-stop"])) : 0,
    now = titles.map(t => installments(t, base, ipca, source.date)), items = monthly ? titles.map(t => gradual(t, base, ipca, source.date, months)) : now, until = Number(state["income-until"]);
  const plan = ladder(items, from, until, state["income-plan"] === "even");
  if (!plan) return stop("Os títulos à venda hoje não cobrem todos esses anos. Escolha outro período.");

  const target = given ? value / plan.cost : value, total = target * plan.cost, flow = yearlyIncome(plan.list, target);
  const last = flow.at(-1).year, ageAt = y => Number(years) + y - Number(source.date.slice(0, 4)), length = last - from + 1;
  const rows = plan.list.map(i => ({ name: titleName(i.title).replace("Tesouro ", ""), rate: rateText(i.title, i.title.buy_rate, number), pays: i.first + "–" + i.last, amount: target / i.least * (i.amount ?? 1), cost: target / i.least * i.price, first: i.first, last: i.last,
    kind: i.title.kind, gross: target / i.least * i.gross }));
  main.append(el("h3", {}, "Renda de " + from + " a " + last), el("div", { class: "kpis" },
    metric(monthly ? "Guardar por mês" : "Investir hoje", money(total), (monthly ? "Até 11/" + state["income-stop"] + ", em " : "Dividido em ") + rows.length + (rows.length === 1 ? " título" : " títulos")),
    metric("Renda por mês, no mínimo", money(target), "Em dinheiro de hoje, após o imposto"),
    metric("Por quanto tempo", length + " anos", years ? "Dos " + ageAt(from) + " aos " + ageAt(last) + " anos de idade" : "O último pagamento é em 12/" + last)),
  note("A renda sobe com a inflação. " + money(target) + " de hoje compram o mesmo em " + from + " e em " + last + ", se você não vender os títulos antes."));
  main.append(el("div", { class: "jobs-table" }, table(rows, [["name", "Comprar"], ["pays", "Paga"], ["amount", "Títulos", number], ["cost", monthly ? "R$ por mês" : "Valor (R$)", whole]])));
  if (monthly) {
    const once = target * ladder(now, from, until, state["income-plan"] === "even").cost;
    main.append(note((months === 1 ? "É 1 depósito" : "São " + months + " depósitos, um por mês") + ", que somam " + money(total * months) + " em dinheiro de hoje. Aumente o valor conforme a inflação. Quem investe tudo de uma vez hoje precisa de " + money(once) + " para a mesma renda."),
      note("A conta supõe que as taxas de hoje continuem até o último depósito. Se elas caírem, será preciso guardar mais. Refaça a conta de tempos em tempos."));
  }

  const double = flow.filter(r => r.titles > 1).map(r => r.year), after = flow.filter(r => r.year > until).map(r => r.year);
  main.append(note(double.length ? "Em " + ranges(double) + ", mais de um título paga ao mesmo tempo e a renda é maior. Você pode guardar essa sobra para depois."
    : "Nenhum ano fica com dois títulos pagando ao mesmo tempo."),
  ...(after.length ? [note("Os pagamentos seguem até " + last + ", depois do ano escolhido, porque o último título paga por " + (plan.list.at(-1).last - plan.list.at(-1).first + 1) + " anos.")] : []),
  note(last >= end ? "Não é uma renda vitalícia. Os títulos à venda hoje pagam até " + end + ". Para depois disso, é preciso ter outra reserva." : "Não é uma renda vitalícia. Os pagamentos terminam em " + last + "."));

  // A custódia só existe acima do limite, somando o que cada tipo paga no mesmo ano.
  const above = Object.keys(payments).filter(kind => flow.some(f => rows.filter(r => r.kind === kind && r.first <= f.year && r.last >= f.year).reduce((t, r) => t + r.gross, 0) > freeWages[kind] * wage));
  if (above.length) main.append(note("Nesta simulação, " + above.map(k => "o " + k.replace("Tesouro ", "") + " paga mais de " + freeWages[k] + " salários mínimos por mês").join(" e ") + ". Sobre o que passa disso, a B3 cobra custódia de 0,10% ao ano, que não está descontada aqui."));

  plot({ title: "Renda por mês em cada ano", period: from + " a " + last, caption: "Média mensal de cada ano, em dinheiro de hoje, após o imposto · R$", lines: [["Renda por mês", "income"]],
    source: "Simulação com taxas do Tesouro Nacional", asOf: collectionDate(source.collected_at), rows: flow.map(r => ({ date: r.year + "-01-01", reference_period: String(r.year), income: r.income })),
    more: details("Ver ano a ano", table(flow.map(r => ({ ...r, age: ageAt(r.year) })), [["year", "Ano", String], ...(years ? [["age", "Idade", String]] : []), ["income", "Renda por mês (R$)", number], ["names", "Quem paga"]])) });
  main.append(el("div", { class: "actions" }, el("a", { class: "text-link", href: shareHash("inflation", { "inflation-view": "direct", "direct-group": "later" }) }, "Ver taxas e preços do Renda+ e do Educa+")));

  finish("renda-educa-renda-mais", { title: "Título", first: "Primeiro ano", last: "Último ano", rate_pct: "Taxa (% a.a. além do IPCA)", price_brl: "Preço de um título (R$)", amount: "Títulos", cost_brl: monthly ? "Guardar por mês (R$ de hoje)" : "Investir (R$)", income_brl: "Renda mensal mínima (R$ de hoje)" },
    plan.list.map((i, k) => ({ title: titleName(i.title), first: i.first, last: i.last, rate_pct: i.title.buy_rate, price_brl: i.title.buy_price, amount: rows[k].amount, cost_brl: rows[k].cost, income_brl: target })),
    "Preços e taxas de " + day(source.date) + ". O Educa+ paga 60 parcelas mensais e o Renda+, 240, sempre no dia 15, a partir de janeiro do primeiro ano.",
    "Cada parcela é o valor de referência do título dividido pelo número de parcelas. O valor de referência é R$ 1.000 em julho de 2000, corrigido pelo IPCA até " + month(rates.at(-1).date) + ": " + money(base) + ".",
    "O imposto de renda incide sobre o rendimento de cada parcela, com 15% acima de 720 dias. A conta divide o preço pago em partes iguais entre as parcelas. O valor exato é calculado pela instituição financeira.",
    "A inflação informada só muda o imposto: quanto maior, menor o valor líquido. A sugerida é o IPCA dos 12 meses até " + month(rates.at(-1).date) + ". Um pagamento a menos de 30 dias da compra também teria IOF, fora desta conta.",
    "Não há custódia para quem não resgata antes, até 4 salários mínimos por mês no Educa+ e 6 no Renda+. A renda mínima considera o menor pagamento de cada título.",
    "Quem vende antes recebe o preço do dia, que pode ser menor do que o investido, e paga custódia. Taxas e preços mudam todo dia.",
    ...(monthly ? ["Para guardar por mês, cada depósito compra os títulos pelo preço de hoje corrigido pela taxa do título e tem seu próprio prazo no imposto. O último depósito é em novembro, porque os pagamentos começam em janeiro."] : []),
    links(["Tesouro Direto · Dúvidas frequentes", "https://www.tesourodireto.com.br/como-investir/duvidas-frequentes/todas-as-duvidas"], ["Tesouro Transparente · Taxas e preços", dataset]));
}
