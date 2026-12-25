const segments = { PF: "Pessoas físicas", PJ: "Empresas" };
const day = value => value.split("-").reverse().join("/");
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

export function renderBankRates({ main, data, el, note, select, state, metric, table, details,
  number, month, download, collectionDate }) {
  const { products, banks, week, month: homeMonth, collected_at } = data.bank_rates;
  const period = product => product.frequency === "M" ? month(homeMonth) : day(week[0]) + " a " + day(week[1]);
  const rate = value => number(value) + "% a.a.";
  const segment = select("rates-segment", "Para quem", Object.entries(segments), "PF");
  const available = products.filter(p => p.segment === state["rates-segment"]);
  const names = Object.entries(banks).sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  main.append(el("div", { class: "filters" }, segment,
    select("rates-product", "Tipo de empréstimo", available.map(p => [p.id, p.name])),
    select("rates-bank", "Ver um banco", [["", "Nenhum selecionado"], ...names], "")));
  const product = available.find(p => p.id === state["rates-product"]);
  const rows = ranked(product, banks), annual = rows.map(r => r.annual);

  const bank = state["rates-bank"];
  if (bank) {
    const found = products.flatMap(p => ranked(p, banks).filter(r => r.code === bank).map(r => ({
      segment: segments[p.segment], product: p.name, annual: r.annual,
      median: median(p.rows.map(row => row[2])), place: r.position + "ª de " + r.total,
    })));
    main.append(el("section", { class: "chart-wrap bank-summary" }, el("h3", {}, banks[bank]),
      table(found, [["product", "Tipo de empréstimo"], ["annual", "Juros (% a.a.)", number], ["place", "Posição"],
        ["median", "Taxa do meio (% a.a.)", number], ["segment", "Para quem"]]),
      note("Período: " + day(week[0]) + " a " + day(week[1]) + ". Imóveis: " + month(homeMonth) + ". Posição 1 é a menor taxa. A taxa do meio deixa metade das instituições acima e metade abaixo.")));
  }

  main.append(el("h3", {}, product.name + " · " + segments[product.segment].toLowerCase() + " · " + period(product)),
    el("div", { class: "kpis" },
      metric("Menor taxa", rate(annual[0]), rows[0].name),
      metric("Taxa do meio", rate(median(annual)), rows.length + " instituições"),
      metric("Maior taxa", rate(annual.at(-1)), rows.at(-1).name)),
    note("Média do que cada instituição cobrou no período, com impostos e encargos. Não é uma oferta: a sua taxa depende do seu perfil, do prazo e da garantia. Uma taxa muito baixa ou muito alta pode vir de poucas operações ou de promoções."),
    table(rows, [["name", "Instituição"], ["annual", "Juros (% a.a.)", number], ["monthly", "Juros (% a.m.)", number],
      ["position", "Posição", value => number(value, 0)]]),
    ...(product.frequency === "M" ? [note("Contratos corrigidos pela Taxa Referencial (TR), a forma com mais instituições na fonte.")] : []));

  const headers = { start: "Início", end: "Fim", segment: "Segmento", product: "Tipo de empréstimo", official: "Nome na fonte",
    position: "Posição", bank: "Instituição", cnpj8: "CNPJ (8 dígitos)", rate_pct_month: "Juros (% a.m.)",
    rate_pct_year: "Juros (% a.a.)", source: "Fonte", collected_at: "Coleta" };
  const monthEnd = new Date(Date.UTC(Number(homeMonth.slice(0, 4)), Number(homeMonth.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const all = products.flatMap(p => ranked(p, banks).map(r => ({
    start: p.frequency === "M" ? homeMonth : week[0], end: p.frequency === "M" ? monthEnd : week[1],
    segment: p.segment, product: p.name, official: p.official, position: r.position, bank: r.name, cnpj8: r.code,
    rate_pct_month: r.monthly, rate_pct_year: r.annual, source: "Banco Central do Brasil", collected_at,
  })));
  const panel = details("Detalhes técnicos",
    note("As taxas são médias ponderadas pelo valor das operações. Nos imóveis, o período é um mês. Nos demais, são cinco dias úteis, divulgados cerca de duas semanas depois. Todas as modalidades, exceto imóveis, são prefixadas."),
    note("Uma instituição fora da lista não fez a operação no período ou não enviou a informação no prazo. Os nomes seguem a fonte. Empresas do mesmo grupo aparecem separadas."),
    note("Os Juros por modalidade, em Composição do crédito, são mensais e usam outra estatística do Banco Central. Os valores não precisam coincidir."),
    note("Coleta em " + day(collectionDate(collected_at)) + "."),
    el("div", { class: "actions" }, el("a", { href: page, target: "_blank", rel: "noopener" }, "Consultar no Banco Central")));
  panel.className = "technical-details";
  main.append(download("Baixar todas as taxas · CSV", all, "juros-por-banco-" + week[1] + ".csv", undefined, key => headers[key]), panel);
}
