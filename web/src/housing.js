const topics = [
  ["prices", "Venda e aluguel · FipeZAP"],
  ["costs", "Custo da construção · SINAPI"],
  ["incc", "Custo da construção · INCC-M"],
  ["loans", "Financiamento imobiliário"],
];
const segments = {
  sale: "Venda residencial", rent: "Aluguel residencial",
  "business-sale": "Venda comercial", "business-rent": "Aluguel comercial",
};
const aggregate = "Índice FipeZAP";
const changes = [["monthly", "No mês", "%"], ["annual", "Em 12 meses", "%"]];
const locations = (obj, first, label) => [
  [first, label], ...Object.keys(obj).filter(k => k !== first).sort((a, b) => a.localeCompare(b, "pt-BR")),
];
const finite = Number.isFinite;

function view(topic, data, filter) {
  const housing = data.housing;
  const snapshot = code => data.rows.filter(r => r.code === code && finite(r.original));
  if (topic === "prices") {
    const segment = filter("segment", "Segmento", Object.entries(segments));
    const prices = housing.prices[segment];
    const city = filter("city", "Cidade", locations(prices, aggregate, "Conjunto das cidades"));
    const scope = city === aggregate ? "Conjunto das cidades" : city;
    const commercial = segment.startsWith("business");
    const rent = segment.endsWith("rent");
    return {
      title: segments[segment] + " · " + scope,
      source: "Fipe · Índice FipeZAP",
      url: "https://www.fipe.org.br/pt-br/indices/fipezap/",
      caption: commercial
        ? "Preços anunciados de salas e conjuntos comerciais de até 200 m²."
        : "Preços anunciados de apartamentos prontos nas cidades acompanhadas.",
      method: "Os anúncios podem diferir dos preços de fechamento. A Fipe utiliza médias móveis trimestrais. As variações vêm do índice divulgado pela Fipe e podem diferir da razão entre preços arredondados. A cobertura muda por segmento.",
      columns: [["price", rent ? "Aluguel mensal" : "Preço de venda", "R$/m²"], ...changes],
      rows: prices[city].map(([date, price, monthly, annual]) => ({ date, price, monthly, annual })),
    };
  }
  if (topic === "costs") {
    const region = filter("region", "Brasil ou UF", locations(housing.costs, "Brasil", "Brasil"));
    return {
      title: "Construção · " + region,
      source: "IBGE · SINAPI · SIDRA 2296",
      url: "https://sidra.ibge.gov.br/tabela/2296",
      caption: "O custo médio de construção por metro quadrado reúne materiais e mão de obra.",
      method: "A tabela 2296 considera a desoneração da folha. As variações mensais e em 12 meses se referem ao custo total publicado pelo IBGE. O preço de venda de um imóvel também depende de fatores como terreno e localização.",
      columns: [["cost", "Custo médio", "R$/m²"], ["materials", "Materiais", "R$/m²"],
        ["labor", "Mão de obra", "R$/m²"], ...changes],
      rows: housing.costs[region].map(([date, cost, materials, labor, monthly, annual]) =>
        ({ date, cost, materials, labor, monthly, annual })),
    };
  }
  if (topic === "incc") return {
    title: "INCC-M · Sete capitais",
    source: "FGV IBRE · BCB/SGS 7456",
    url: "https://portalibre.fgv.br/estudos-e-pesquisas/indices-de-precos/incc",
    caption: "O INCC-M mede a variação dos custos de construção habitacional em sete capitais.",
    method: "A coleta vai do dia 21 do mês anterior ao dia 20 do mês de referência. Os acumulados compõem as taxas mensais com calendário completo. O SINAPI tem abrangência e metodologia próprias.",
    columns: [["monthly", "No mês", "%"], ["year", "No ano", "%"], ["annual", "Em 12 meses", "%"]],
    rows: snapshot(7456).map(r => ({ date: r.date, monthly: r.original, year: r.inflation_ytd, annual: r.inflation12 })),
  };

  const loans = new Map(housing.loans.map(([date, granted, rate]) => [date, { date, granted, rate }]));
  for (const row of snapshot(20612)) {
    if (row.date >= housing.loans[0][0])
      loans.set(row.date, { ...loans.get(row.date), date: row.date, balance: row.original });
  }
  return {
    title: "Financiamento imobiliário · Pessoas físicas",
    source: "Banco Central · SGS 20612, 20704 e 20774",
    url: "https://www.bcb.gov.br/estatisticas/estatisticasmonetariascredito",
    caption: "Recursos direcionados a pessoas físicas. Os juros refletem os novos contratos do mês.",
    method: "O saldo no fim do mês (20612) é o estoque da carteira. As concessões (20704) representam as novas operações do mês. A taxa média anual (20774) é ponderada pelo valor concedido. Valores monetários em reais correntes.",
    columns: [["balance", "Saldo da carteira", "R$ milhões"], ["granted", "Novos contratos", "R$ milhões"],
      ["rate", "Juros médios", "% a.a."]],
    rows: [...loans.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export function renderHousing({ main, el, note, select, state, metric, table, details,
  number, month, download, message, charts, colors, data, collectionDate }) {
  if (!data.housing) {
    main.append(message("Dados de imóveis indisponíveis nesta publicação."));
    return;
  }
  const controls = el("div", { class: "filters" });
  const filter = (name, label, options, initial) => {
    const key = "housing-" + name;
    controls.append(select(key, label, options, initial));
    return state[key];
  };
  const topic = filter("topic", "Tema", topics);
  const panel = view(topic, data, filter);
  const { title, columns, source, url } = panel;
  const span = filter("window", "Histórico", [["12", "12 meses"], ["24", "24 meses"],
    ["36", "36 meses"], ["all", "Todo o período"]], "24");
  const rows = span === "all" ? panel.rows : panel.rows.slice(-Number(span));
  main.append(controls);
  if (!rows.length) {
    main.append(message("Não há dados publicados para essa seleção."));
    return;
  }
  const period = month(rows[0].date) + " a " + month(rows.at(-1).date);
  const cards = el("div", { class: "kpis summary-cards housing-cards" });
  for (const [key, label, unit] of columns.slice(0, 3)) {
    const ref = rows.findLast(r => finite(r[key]));
    let value = "—";
    if (ref) {
      if (unit === "R$/m²") value = "R$ " + number(ref[key]) + "/m²";
      else if (unit === "R$ milhões") value = "R$ " + number(ref[key] / 1000) + " bi";
      else value = number(ref[key]) + unit;
    }
    cards.append(metric(label, value, ref ? month(ref.date) : "Indisponível"));
  }
  main.append(el("h3", {}, title), note(panel.caption), cards);
  const selector = select("housing-metric", "Indicador do gráfico", columns.map(([key, label]) => [key, label]));
  const [key, label, unit] = columns.find(([k]) => k === state["housing-metric"]);
  const chartTitle = title + " · " + label;
  const plot = el("div", { class: "chart", role: "group", "aria-label": chartTitle }, "Carregando gráfico…");
  const box = el("section", { class: "chart-wrap treasury-chart housing-chart" }, selector,
    note(unit + " · " + period), plot, note(source));
  main.append(box);

  const collected = data.housing.collected_at;
  const snapshotDate = data.manifest?.created_at;
  const asOf = topic === "incc" || key === "balance" ? snapshotDate : collected;
  charts().then(c => c.drawLines(plot, [{ name: label, metric: key, unit, rows, color: colors[0] }], [unit],
    { title: chartTitle, source, period, asOf: collectionDate(asOf) })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte a tabela de histórico.", "error"));
  });
  const fields = columns.map(([k, name, u]) => [k, name + " (" + u + ")", number]);
  const headers = { date: "Referência", scope: "Recorte", ...Object.fromEntries(fields),
    source: "Fonte", url: "Endereço da fonte", collected_at: "Coleta", snapshot_at: "Coleta do saldo" };
  const csvRows = rows.map(r => ({ date: r.date, scope: title,
    ...Object.fromEntries(columns.map(([k]) => [k, r[k] ?? null])), source, url,
    collected_at: topic === "incc" ? snapshotDate : collected,
    ...(topic === "loans" ? { snapshot_at: snapshotDate } : {}) }));
  main.append(details("Ver histórico em tabela", table([...rows].reverse(), [["date", "Referência", month], ...fields])),
    download("Baixar histórico · CSV", csvRows, "imoveis-" + topic + ".csv", Object.keys(csvRows[0]), k => headers[k]));

  const link = (text, href) => el("a", { href, target: "_blank", rel: "noopener noreferrer" }, text);
  const sources = details("Fontes e metodologia", note(panel.method), link(source, url),
    note("Coleta dos dados exibidos em " + collectionDate(asOf).split("-").reverse().join("/") + ". Campos vazios indicam dados indisponíveis."));
  if (topic === "prices") sources.append(
    note("A pesquisa do Secovi-SP acompanha vendas, lançamentos e oferta de imóveis novos na cidade de São Paulo. Esse recorte é distinto dos anúncios do FipeZAP."),
    link("Consultar a pesquisa mensal do Secovi-SP", "https://secovi.com.br/pesquisa-mensal-do-mercado-imobiliario/"));
  if (topic === "costs" || topic === "incc") sources.append(
    note("A FGV também calcula o INCC-DI, do primeiro ao último dia do mês, e o INCC-10, do dia 11 do mês anterior ao dia 10 do mês de referência. Os históricos dessas variantes dependem das condições de acesso da FGV."),
    link("Consultar as variantes do INCC", "https://portalibre.fgv.br/estudos-e-pesquisas/indices-de-precos/incc"));
  main.append(sources);
}
