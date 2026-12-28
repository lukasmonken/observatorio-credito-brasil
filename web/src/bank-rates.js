import { toolKit } from "./tool-kit.js";

const segments = { PF: "Pessoas físicas", PJ: "Empresas" };
const day = value => value.split("-").reverse().join("/");
const spans = [2, 3, 6, 12];
const page = "https://www.bcb.gov.br/estatisticas/txjuros";

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b), half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

// Taxas iguais dividem a mesma posição. A primeira é a menor.
export function ranked(product, banks) {
  return product.rows.map(([code, monthly, annual]) => ({
    code, name: banks[code], monthly, annual, total: product.rows.length,
    position: 1 + product.rows.filter(row => row[2] < annual).length,
  }));
}

const compound = annual => (1 + annual / 100) ** (1 / 12), yearly = monthly => 100 * (monthly ** 12 - 1);

// Meses com dados de um tipo de empréstimo. Imóveis só têm meses fechados.
export function monthsOf(history, product) {
  const last = history.complete[product.frequency];
  return { closed: history.dates.filter(d => d <= last), current: product.frequency === "W" ? history.dates.find(d => d > last) : undefined };
}

// Média das taxas mensais de cada instituição nos meses pedidos, devolvida também ao ano.
export function averages(history, id, months) {
  const wanted = months.map(m => history.dates.indexOf(m));
  return Object.entries(history.series[id]).flatMap(([code, [first, ...values]]) => {
    const found = wanted.map(i => values[i - first]).filter(v => v !== undefined && v !== null);
    if (!found.length) return [];
    const mean = found.reduce((sum, v) => sum + compound(v), 0) / found.length;
    return [[code, 100 * (mean - 1), found.length === 1 ? found[0] : yearly(mean), found.length]];
  }).sort((a, b) => a[2] - b[2] || a[0].localeCompare(b[0]));
}

// Uma linha por mês: a taxa do meio entre as instituições e a do banco escolhido.
export function evolution(history, id, months, bank) {
  const list = Object.entries(history.series[id]), [start, ...own] = history.series[id][bank] || [0];
  return months.map(date => {
    const i = history.dates.indexOf(date);
    const values = list.map(([, [first, ...rates]]) => rates[i - first]).filter(v => v !== undefined && v !== null);
    return { date, median: median(values), bank: own[i - start] ?? null, count: values.length };
  });
}

export function renderBankRates(ui) {
  const { main, data, el, note, select, state, metric, table, details, number, month, download, message, collectionDate } = ui;
  const history = data.bank_rates_history, { plot } = toolKit(ui);
  const { products, week, month: homeMonth, collected_at } = data.bank_rates, banks = { ...history.banks, ...data.bank_rates.banks };
  const rate = value => number(value) + "% a.a.";
  const segment = select("rates-segment", "Para quem", Object.entries(segments), "PF");
  const available = products.filter(p => p.segment === state["rates-segment"]);
  const names = Object.entries(banks).sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  main.append(el("div", { class: "filters" }, segment,
    select("rates-product", "Tipo de empréstimo", available.map(p => [p.id, p.name])),
    select("rates-bank", "Ver um banco", [["", "Nenhum selecionado"], ...names], "")));
  const product = available.find(p => p.id === state["rates-product"]), { closed, current } = monthsOf(history, product);
  const range = months => months.length === 1 ? month(months[0]) : month(months[0]) + " a " + month(months.at(-1));
  const recent = p => p.frequency === "M" ? month(homeMonth) : day(week[0]) + " a " + day(week[1]);
  main.append(el("div", { class: "filters" }, select("rates-period", "Período", [["week", "Mais recente · " + recent(product)],
    ...(current ? [["current", "Mês em andamento · até " + day(history.until)]] : []),
    ...(product.frequency === "M" && closed.at(-1) === homeMonth ? [] : [["1", "Último mês completo · " + month(closed.at(-1))]]),
    ...spans.map(n => [n, "Média de " + n + " meses · " + range(closed.slice(-n))]), ["month", "Escolher um mês"]], "week"),
  ...(state["rates-period"] === "month" ? [select("rates-month", "Mês", [...closed, ...(current ? [current] : [])].reverse().map(d => [d, month(d)]), closed.at(-1))] : [])));
  const mode = state["rates-period"], several = spans.map(String).includes(mode);
  // Os meses pedidos, no calendário de cada tipo de empréstimo.
  const monthsFor = p => {
    const own = monthsOf(history, p);
    return mode === "current" ? [own.current || own.closed.at(-1)] : mode === "month" ? [state["rates-month"]] : own.closed.slice(-Number(mode));
  };
  const chosen = p => mode === "week" ? p : { ...p, rows: averages(history, p.id, monthsFor(p)) };
  const partial = p => monthsFor(p).at(-1) > monthsOf(history, p).closed.at(-1);
  const period = p => mode === "week" ? recent(p) : range(monthsFor(p)) + (!partial(p) ? "" : p.frequency === "M" ? ", ainda sem dados" : ", até " + day(history.until));
  const picked = chosen(product), meets = new Map(picked.rows.map(row => [row[0], row[3]]));
  const rows = ranked(picked, banks).map(r => ({ ...r, months: meets.get(r.code) + " de " + monthsFor(product).length })), annual = rows.map(r => r.annual);

  const bank = state["rates-bank"];
  if (bank) {
    const found = products.map(chosen).flatMap(p => ranked(p, banks).filter(r => r.code === bank).map(r => ({
      segment: segments[p.segment], product: p.name, annual: r.annual,
      median: median(p.rows.map(row => row[2])), place: r.position + "ª de " + r.total,
    })));
    main.append(el("section", { class: "chart-wrap bank-summary" }, el("h3", {}, banks[bank]),
      found.length ? table(found, [["product", "Tipo de empréstimo"], ["annual", "Juros (% a.a.)", number], ["place", "Posição"],
        ["median", "Taxa do meio (% a.a.)", number], ["segment", "Para quem"]]) : note("Sem taxas desta instituição no período."),
      note("Período: " + period(products.find(p => p.frequency === "W")) + ". Imóveis: " + period(products.find(p => p.frequency === "M")) + ". Posição 1 é a menor taxa. A taxa do meio deixa metade das instituições acima e metade abaixo.")));
  }

  if (!rows.length) return void main.append(message("Nenhuma instituição tem taxas deste tipo no período."));
  main.append(el("h3", {}, product.name + " · " + segments[product.segment].toLowerCase() + " · " + period(product)),
    el("div", { class: "kpis" },
      metric("Menor taxa", rate(annual[0]), rows[0].name),
      metric("Taxa do meio", rate(median(annual)), rows.length + " instituições"),
      metric("Maior taxa", rate(annual.at(-1)), rows.at(-1).name)),
    note("Média do que cada instituição cobrou no período, com impostos e encargos. Não é uma oferta: a sua taxa depende do seu perfil, do prazo e da garantia. Uma taxa muito baixa ou muito alta pode vir de poucas operações ou de promoções."));

  // O mês em andamento fica fora da linha, porque ainda vai mudar.
  const points = evolution(history, product.id, closed, bank), owned = bank && points.some(p => p.bank !== null);
  plot({ title: product.name + " · evolução dos juros", period: range(closed), unit: "% a.a.", rows: points, source: "Banco Central",
    asOf: collectionDate(history.collected_at), lines: [["Taxa do meio", "median"], ...(owned ? [[banks[bank], "bank"]] : [])],
    caption: "Média de cada mês. A taxa do meio deixa metade das instituições acima e metade abaixo." + (!bank ? " Escolha um banco para comparar." : owned ? "" : " A instituição escolhida não tem dados neste tipo."),
    more: details("Ver mês a mês", table([...points].reverse(), [["date", "Mês", month], ["median", "Taxa do meio (% a.a.)", number],
      ...(owned ? [["bank", "Banco (% a.a.)", number]] : []), ["count", "Instituições", v => number(v, 0)]])) });

  main.append(el("h3", {}, "Todas as instituições"), ...(several ? [note("Média de cada instituição no período, com o mesmo peso para cada mês. Quando faltam meses, vale a média dos que têm dados.")] : []),
    el("div", { class: "rates-table" }, table(rows, [["name", "Instituição"], ["annual", "Juros (% a.a.)", number], ["monthly", "Juros (% a.m.)", number],
      several ? ["months", "Meses com dados"] : ["position", "Posição", value => number(value, 0)]])),
    ...(product.frequency === "M" ? [note("Contratos corrigidos pela Taxa Referencial (TR), a forma com mais instituições na fonte.")] : []));

  const headers = { start: "Início", end: "Fim", segment: "Segmento", product: "Tipo de empréstimo", official: "Nome na fonte",
    month: "Mês", position: "Posição", bank: "Instituição", cnpj8: "CNPJ (8 dígitos)", rate_pct_month: "Juros (% a.m.)",
    rate_pct_year: "Juros (% a.a.)", source: "Fonte", collected_at: "Coleta" };
  const monthEnd = date => new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const dates = p => mode === "week" ? p.frequency === "M" ? [homeMonth, monthEnd(homeMonth)] : week
    : [monthsFor(p)[0], partial(p) ? history.until : monthEnd(monthsFor(p).at(-1))];
  const all = products.map(chosen).flatMap(p => ranked(p, banks).map(r => ({
    start: dates(p)[0], end: dates(p)[1],
    segment: p.segment, product: p.name, official: p.official, position: r.position, bank: r.name, cnpj8: r.code,
    rate_pct_month: r.monthly, rate_pct_year: r.annual, source: "Banco Central do Brasil", collected_at: mode === "week" ? collected_at : history.collected_at,
  })));
  const past = Object.entries(history.series[product.id]).flatMap(([code, [first, ...values]]) => values.flatMap((v, i) => v === null ? [] : [{
    month: history.dates[first + i], product: product.name, bank: banks[code], cnpj8: code, rate_pct_year: v, source: "Banco Central do Brasil", collected_at: history.collected_at }]))
    .sort((a, b) => a.month.localeCompare(b.month) || a.rate_pct_year - b.rate_pct_year);
  const panel = details("Detalhes técnicos",
    note("As taxas são médias ponderadas pelo valor das operações. Nos imóveis, o período é um mês. Nos demais, são cinco dias úteis, divulgados cerca de duas semanas depois. Todas as modalidades, exceto imóveis, são prefixadas."),
    note("A média de um mês junta os períodos de cinco dias úteis que cabem inteiros nele, com o mesmo peso. A de vários meses usa as médias mensais. A conta é feita com a taxa ao mês e depois convertida ao ano. A fonte não informa o valor emprestado em cada período, por isso estas médias não consideram o volume."),
    note("O histórico por mês começa em " + month(history.dates[0]) + ". O mês em andamento muda até fechar, cerca de duas semanas depois do fim."),
    note("Uma instituição fora da lista não fez a operação no período ou não enviou a informação no prazo. Os nomes seguem a fonte. Empresas do mesmo grupo aparecem separadas."),
    note("Os Juros por modalidade, em Composição do crédito, são mensais e usam outra estatística do Banco Central. Os valores não precisam coincidir."),
    note("Coleta em " + day(collectionDate(collected_at)) + "."),
    el("div", { class: "actions" }, el("a", { href: page, target: "_blank", rel: "noopener" }, "Consultar no Banco Central")));
  panel.className = "technical-details";
  main.append(download("Baixar todas as taxas · CSV", all, "juros-por-banco-" + dates(product)[1] + ".csv", undefined, key => headers[key]),
    download("Baixar histórico deste tipo · CSV", past, "historico-juros-" + product.id + ".csv", undefined, key => headers[key]), panel);
}
