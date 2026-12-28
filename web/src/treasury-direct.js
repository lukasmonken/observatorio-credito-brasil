import { monthlyRates } from "./calculator.js";
import { finite } from "./model.js";
import { shareHash } from "./share.js";
import { renderYieldCurve } from "./yield-curve.js";

export const dataset = "https://www.tesourotransparente.gov.br/ckan/dataset/taxas-dos-titulos-ofertados-pelo-tesouro-direto";
const later = kind => /^Tesouro (Renda|Educa)\+/.test(kind);
export const groups = [["main", "Selic, prefixado e inflação"], ["later", "Renda+ e Educa+"], ["all", "Todos os tipos"]];
export const titleId = t => t.kind.replace("Tesouro ", "").toLowerCase().replaceAll("+", "").replaceAll(" ", "_") + "_" + t.maturity;
// Renda+ e Educa+ são conhecidos pelo ano em que os pagamentos começam, não pelo último vencimento.
const spread = { "Tesouro Renda+": 19, "Tesouro Educa+": 4 };
export const titleName = t => t.kind.replace(" com Juros Semestrais", " com juros semestrais") + " " + (Number(t.maturity.slice(0, 4)) - (spread[t.kind] ?? 0));
export const index = kind => kind === "Tesouro Selic" ? "Selic" : kind.startsWith("Tesouro IGPM+") ? "IGP-M" : kind.startsWith("Tesouro Prefixado") ? "" : "IPCA";
export const rateText = (t, rate, number) => !finite(rate) ? "—" : (index(t.kind) ? index(t.kind) + (rate < 0 ? " − " : " + ") + number(Math.abs(rate)) : number(rate)) + "%";

// Última taxa do mês que fica `back` meses antes do mais recente.
export function rateBefore(title, date, back) {
  const n = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 - back;
  const month = Math.floor(n / 12) + "-" + String(n % 12 + 1).padStart(2, "0");
  return { month: month + "-01", rate: title.history.find(row => row[0].startsWith(month))?.[1] ?? null };
}

export function choose(titles, scope, group) {
  const order = ["Tesouro Selic", "Tesouro Prefixado", "Tesouro Prefixado com Juros Semestrais", "Tesouro IPCA+", "Tesouro IPCA+ com Juros Semestrais"];
  const rank = t => { const i = order.indexOf(t.kind); return i < 0 ? order.length : i; };
  return titles.filter(t => (scope === "all" || t.offered) && (group === "all" || later(t.kind) === (group === "later")))
    .sort((a, b) => rank(a) - rank(b) || a.kind.localeCompare(b.kind) || a.maturity.localeCompare(b.maturity));
}

// Inflação que faz o prefixado render o mesmo que o IPCA+ do mesmo tipo com o vencimento mais próximo.
export function impliedInflation(title, titles) {
  if (!title.kind.startsWith("Tesouro Prefixado")) return null;
  const kind = title.kind.replace("Prefixado", "IPCA+"), gap = t => Math.abs(Date.parse(t.maturity) - Date.parse(title.maturity)) / 864e5;
  const pair = titles.filter(t => t.kind === kind).sort((a, b) => gap(a) - gap(b))[0];
  // Com mais de um ano e meio de diferença, a comparação deixa de valer.
  if (!pair || gap(pair) > 548) return null;
  return { pair, value: 100 * ((1 + title.buy_rate / 100) / (1 + pair.buy_rate / 100) - 1) };
}

// Um ponto por mês: o prefixado de prazo mais próximo do escolhido, comparado com o IPCA+ de vencimento parecido.
export function impliedHistory(rows, years) {
  const term = r => (Date.parse(r[1]) - Date.parse(r[0])) / 864e5 / 365.25, months = new Map();
  for (const r of rows) {
    const best = months.get(r[0]);
    if (!best || Math.abs(term(r) - years) < Math.abs(term(best) - years)) months.set(r[0], r);
  }
  return [...months.values()].map(([date, maturity, rate, other, real]) => ({ date, term: term([date, maturity]), rate, real,
    title: "Prefixado " + maturity.slice(0, 4), pair: "IPCA+ " + other.slice(0, 4), value: 100 * ((1 + rate / 100) / (1 + real / 100) - 1) }));
}

// IPCA acumulado em 12 meses, na data do último dia do mês de referência.
export const yearlyInflation = rates => rates.slice(11).map((r, i) => {
  const [year, month] = r.date.split("-").map(Number);
  return { date: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10), value: 100 * (rates.slice(i, i + 12).reduce((f, x) => f * (1 + x.rate / 100), 1) - 1) };
});

export function renderTreasuryDirect({ main, data, el, note, select, state, metric, table, details,
  number, month, download, message, charts, colors, collectionDate, series }) {
  const base = data.treasury_direct, { titles, date } = base, day = d => d.split("-").reverse().join("/");
  main.append(el("div", { class: "filters" }, select("direct-scope", "Mostrar", [["offered", "Títulos à venda"], ["all", "Todos, com os que saíram de venda"]], "offered"),
    select("direct-group", "Tipo", groups, "main")));
  const list = choose(titles, state["direct-scope"], state["direct-group"]);
  const cards = ["Tesouro Selic", "Tesouro Prefixado", "Tesouro IPCA+"].map(kind => titles.filter(t => t.offered && t.kind === kind).sort((a, b) => a.maturity.localeCompare(b.maturity))[0]);
  const notes = ["Acompanha a taxa básica de juros", "Taxa fixa até o vencimento", "Inflação mais uma taxa fixa"];
  main.append(el("h3", {}, "Taxas de " + day(date)),
    el("div", { class: "kpis" }, ...cards.map((t, i) => metric(titleName(t), rateText(t, t.buy_rate, number) + " ao ano", notes[i]))));
  const [recent, year] = [1, 12].map(back => rateBefore(titles[0], date, back).month);
  main.append(el("div", { class: "jobs-table" }, table(list.map(t => ({ name: titleName(t), maturity: day(t.maturity), rate: rateText(t, t.buy_rate, number), price: t.buy_price,
    recent: rateText(t, rateBefore(t, date, 1).rate, number), year: rateText(t, rateBefore(t, date, 12).rate, number) })),
  [["name", "Título"], ["maturity", "Vencimento"], ["rate", "Rende por ano"], ["price", "Preço de um título (R$)", number],
    ["recent", "Taxa no fim de " + month(recent)], ["year", "Taxa no fim de " + month(year)]])),
  note("A taxa vale para quem compra e fica até o vencimento, antes do imposto e da custódia. Quem vende antes recebe o preço do dia, que pode ser menor do que o investido."),
  ...(base.unpriced.length ? [note("Também à venda, mas sem preço neste arquivo do Tesouro: " + base.unpriced.map(([kind, maturity]) => kind + " " + maturity.slice(0, 4)).join(", ") + ".")] : []),
  el("div", { class: "actions" }, el("a", { class: "text-link", href: shareHash("calculators", { "calculators-view": "bonds" }) }, "Simular um investimento até o vencimento"),
    el("a", { class: "text-link", href: shareHash("inflation", { "inflation-view": "income" }) }, "Montar uma renda mensal por muitos anos")));

  if (state["direct-group"] !== "later") renderYieldCurve({ main, base, el, note, select, state, metric, table, details, number, message, charts, collectionDate, series });

  const implied = list.map(t => ({ t, ...impliedInflation(t, titles) })).filter(r => r.pair);
  if (implied.length) main.append(el("h3", {}, "Inflação implícita nos prefixados"),
    el("div", { class: "jobs-table" }, table(implied.map(r => ({ name: titleName(r.t), rate: r.t.buy_rate, value: r.value, pair: titleName(r.pair) + ", " + rateText(r.pair, r.pair.buy_rate, number) })),
      [["name", "Título"], ["rate", "Taxa (% ao ano)", number], ["value", "Inflação implícita (% ao ano)", number], ["pair", "Comparado com"]])),
    note("É a inflação média, até o vencimento, que faria o prefixado render o mesmo que o IPCA+ de prazo parecido. Se a inflação ficar abaixo dela, o prefixado rende mais. Se ficar acima, o IPCA+ rende mais."),
    note("Não é uma previsão. A taxa do prefixado também embute um prêmio pelo risco de a inflação subir."));

  if (state["direct-group"] !== "later" && base.implied?.length) {
    main.append(el("h3", {}, "Inflação implícita mês a mês"), el("div", { class: "filters" }, select("direct-term", "Prazo do prefixado", [["3", "Perto de 3 anos"], ["5", "Perto de 5 anos"]], "3")));
    const history = impliedHistory(base.implied, Number(state["direct-term"])), first = history[0], last = history.at(-1), top = history.reduce((a, b) => b.value > a.value ? b : a), low = history.reduce((a, b) => b.value < a.value ? b : a);
    const prices = yearlyInflation(monthlyRates(433, series.get(433) || [])).filter(r => r.date.slice(0, 7) >= first.date.slice(0, 7));
    const label = r => month(r.date.slice(0, 7) + "-01"), period = label(first) + " a " + label(last), heading = "Inflação implícita e IPCA", source = "Tesouro Nacional, Tesouro Direto, e IBGE, IPCA";
    const chart = el("div", { class: "chart", role: "group", "aria-label": heading + " · " + period });
    main.append(el("div", { class: "kpis" }, metric("Agora", number(last.value) + "%", day(last.date) + ", " + last.title), metric("Mais alta", number(top.value) + "%", label(top)), metric("Mais baixa", number(low.value) + "%", label(low))),
      el("section", { class: "chart-wrap" }, chart, note(source + " · Último dia de cada mês · " + period + " · % ao ano"),
        note("A inflação implícita olha para a frente, até o vencimento. O IPCA em 12 meses mostra o que já aconteceu."),
        details("Ver mês a mês em tabela", table([...history].reverse().map(r => ({ ...r, when: day(r.date) })), [["when", "Data"], ["value", "Inflação implícita (% ao ano)", number], ["title", "Prefixado"], ["rate", "Taxa (%)", number], ["pair", "Comparado com"], ["real", "Taxa além do IPCA (%)", number]]))));
    charts().then(c => c.drawLines(chart, [{ name: "Inflação implícita", color: colors[0], unit: "% a.a.", metric: "value", rows: history.map(r => ({ ...r, reference_period: day(r.date) })) },
      { name: "IPCA em 12 meses", color: colors[1], unit: "% a.a.", metric: "value", rows: prices }], ["% a.a."], { title: heading, source, period, asOf: collectionDate(base.collected_at) }))
      .catch(() => { if (chart.isConnected) chart.replaceChildren(message("Gráfico indisponível. Consulte a tabela.", "error")); });
  }

  const initial = list.find(t => t.kind === "Tesouro IPCA+" && t.offered) ?? list[0];
  main.append(el("div", { class: "filters" }, select("direct-title", "Histórico do título", list.map(t => [titleId(t), titleName(t)]), titleId(initial)),
    select("direct-metric", "Medida", [["rate", "Taxa de compra"], ["price", "Preço de venda"]], "rate")));
  const chosen = list.find(t => titleId(t) === state["direct-title"]) ?? initial, price = state["direct-metric"] === "price";
  const rows = chosen.history.map(([when, rate, value]) => ({ date: when, reference_period: day(when), value: price ? value : rate }));
  const unit = price ? "R$" : "% a.a.", title = (price ? "Preço de venda" : "Taxa de compra") + " · " + titleName(chosen), period = day(rows[0].date) + " a " + day(date), source = "Tesouro Nacional, Tesouro Direto";
  const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
  main.append(el("section", { class: "chart-wrap" }, el("h3", {}, title), plot, note(source + " · Último dia de cada mês · " + period + " · " + (price ? "R$" : (index(chosen.kind) ? "% ao ano, além " + (index(chosen.kind) === "Selic" ? "da Selic" : "do " + index(chosen.kind)) : "% ao ano"))),
    note(price ? "É o que recebe, por título, quem vende antes do vencimento, sem descontar imposto e custódia." + (/Semestrais/.test(chosen.kind) ? " O preço cai a cada pagamento semestral de juros." : "")
      : "Quando a taxa sobe, o preço dos títulos já comprados cai. Quando a taxa cai, o preço sobe. No Tesouro Selic, essa variação costuma ser pequena."),
    details("Ver histórico em tabela", table([...rows].reverse(), [["reference_period", "Data"], ["value", price ? "Preço (R$)" : "Taxa (% ao ano)", number]]))));
  charts().then(c => c.drawLines(plot, [{ name: titleName(chosen), color: colors[0], unit, metric: "value", rows }], [unit], {
    title, source, period, asOf: collectionDate(base.collected_at),
  })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico em tabela.", "error"));
  });

  const headers = { date: "Data", title: "Título", maturity: "Vencimento", offered: "À venda", index: "Indexador", rate: "Taxa de compra (% a.a.)", price: "Preço de venda (R$)", source: "Fonte" };
  const exported = titles.flatMap(t => t.history.map(([when, rate, value]) => ({ date: when, title: titleName(t), maturity: t.maturity, offered: t.offered ? "Sim" : "Não",
    index: index(t.kind) || "Prefixado", rate, price: value, source })));
  const panel = details("Detalhes técnicos",
    note("O Tesouro publica as taxas e os preços da manhã de cada dia útil. Os valores mudam durante o dia, e o site oficial mostra os do momento."),
    note("Um título aparece como à venda quando foi vendido em pelo menos um dos últimos cinco dias com registro, até " + day(base.sold_until) + "."),
    note("O nome do Renda+ e do Educa+ traz o ano em que os pagamentos começam. O Renda+ paga por 20 anos, e o Educa+, por 5. A coluna Vencimento mostra o último pagamento."),
    note("Inflação implícita: (1 + taxa do prefixado) ÷ (1 + taxa do IPCA+) − 1, antes do imposto. A comparação usa o título do mesmo tipo com o vencimento mais próximo, mesmo que já não esteja à venda, com até um ano e meio de diferença."),
    note("Na inflação implícita mês a mês, cada ponto usa o prefixado sem juros semestrais de prazo mais próximo do escolhido. Os dois títulos têm mais de um ano até o vencimento. O título muda com o tempo, e o prazo real também: a tabela mostra quais foram usados."),
    note("Títulos com juros semestrais pagam parte do rendimento a cada seis meses. Os outros pagam tudo no fim."),
    note("O histórico mostra o último dia com preço em cada mês e só inclui títulos que ainda não venceram."),
    el("div", { class: "actions" }, el("a", { href: dataset, target: "_blank", rel: "noopener" }, "Tesouro Transparente · Taxas e preços"),
      el("a", { href: "https://www.tesourodireto.com.br/", target: "_blank", rel: "noopener" }, "Site do Tesouro Direto")));
  panel.className = "technical-details";
  main.append(download("Baixar todos os títulos e o histórico · CSV", exported, "tesouro-direto.csv", undefined, k => headers[k]), panel);
}
