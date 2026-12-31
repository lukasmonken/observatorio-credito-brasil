import { readable } from "./model.js";
const source = "MDIC · Comex Stat";
const fields = { exports: "Exportações", imports: "Importações", balance: "Saldo" };
const headers = {
  date: "Referência", country: "Parceiro", product: "Produto (SH2)",
  ...fields, unit: "Unidade", source: "Fonte", source_url: "Consulta oficial",
  source_updated_at: "Publicação da fonte",
};

const pair = (exports = 0, imports = 0) => ({ exports, imports, balance: exports - imports });

// Cada linha guarda o país e o capítulo, seguidos de pares mensais em US$ inteiros.
export function summarize(series, index) {
  let exports = 0, imports = 0;
  for (const row of series) {
    exports += row[2 + index * 2];
    imports += row[3 + index * 2];
  }
  return pair(exports, imports);
}

export function renderComex({
  main, el, note, select, state, metric, table, details, number, month,
  download, message, charts, colors, data,
}) {
  const trade = data.comex;
  if (!trade?.months?.length || !trade.series?.length) {
    main.append(message("Comércio por parceiro e produto indisponível nesta versão."));
    return;
  }
  const { months, countries, products, series, source_updated_at, source_url, unit } = trade;
  const productName = key => key === "NA" ? products[key] : key + " · " + products[key];
  const productCodes = Object.keys(products).sort();
  const productOptions = productCodes.map(key => [key, productName(key)]);
  const stale = (state["comex-country"] && !["all", ...countries].includes(state["comex-country"])) ||
    (state["comex-product"] && !["all", ...productCodes].includes(state["comex-product"])) ||
    (state["comex-reference"] && !months.includes(state["comex-reference"]));
  const controls = el("div", { class: "filters labor-filters" },
    select("comex-country", "Parceiro comercial", [["all", "Todos os parceiros"], ...countries], "all"),
    select("comex-product", "Produto · capítulo SH2", [["all", "Todos os produtos"], ...productOptions], "all"),
    select("comex-reference", "Referência do resumo", [...months].reverse().map(m => [m, month(m)]), months.at(-1)));
  const country = state["comex-country"], product = state["comex-product"];
  const date = state["comex-reference"], ref = months.indexOf(date);
  const countryLabel = country === "all" ? "Todos os parceiros" : country;
  const productLabel = product === "all" ? "Todos os produtos" : productName(product);
  const selected = series.filter(([partner, code]) =>
    (country === "all" || country === partner) && (product === "all" || product === code));
  const history = months.map((date, i) => ({ date, ...summarize(selected, i) }));
  const millions = value => number(value / 1e6, value !== 0 && Math.abs(value) < 10000 ? 6 : 2);
  const dollars = value => readable(value / 1e6, "US$ milhões");
  const columns = Object.entries(fields).map(([key, label]) => [key, label, millions]);
  const csv = (label, rows, name) => download(label, rows.map(row => ({
    date: row.date, country: countryLabel, product: productLabel, ...row,
    unit, source, source_url, source_updated_at,
  })), "comex-" + name + ".csv", Object.keys(headers), key => headers[key]);
  main.append(
    el("h3", {}, "Comércio de bens · Comex Stat"),
    note(`${productCodes.length - 1} grupos de produtos · ${countries.length - 1} maiores parceiros nos últimos ${months.length} meses e demais parceiros agrupados.`),
    controls,
    ...(stale ? [message("Parte da seleção saiu da janela desta edição. Confira os filtros atualizados acima.")] : []),
    el("div", { class: "summary-range" }, `${month(date)} · Valores FOB`),
    el("div", { class: "kpis summary-cards comex-cards" }, Object.entries(fields).map(([key, label]) =>
      metric(label, dollars(history[ref][key])))),
  );

  const period = month(months[0]) + "–" + month(months.at(-1));
  const title = countryLabel + " · " + (product === "all" ? productLabel :
    product === "NA" ? productLabel : "SH2 " + product);
  const plot = el("div", { class: "chart", role: "group", "aria-label": title }, "Carregando gráfico…");
  main.append(el("section", { class: "chart-wrap comex-chart" },
    el("h3", {}, title),
    product !== "all" && product !== "NA" ? note(products[product]) : null,
    note(`Exportações e importações · Valores FOB · ${period}`), plot,
    details("Ver histórico mensal", table(history, [["date", "Mês", month], ...columns])),
    csv("Baixar histórico · CSV", history, "historico"), note(source)));
  const traces = ["exports", "imports"].map((key, i) => ({
    name: fields[key], metric: key, unit: "US$ milhões", color: colors[i],
    rows: history.map(row => ({ date: row.date, [key]: row[key] / 1e6 })),
  }));
  charts().then(c => c.drawLines(plot, traces, ["US$ milhões"], {
    title, source, period, asOf: source_updated_at,
  })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico mensal.", "error"));
  });

  if (country === "all" || product === "all") {
    const options = [];
    if (country === "all") options.push(["country", "Parceiros"]);
    if (product === "all") options.push(["product", "Produtos"]);
    const by = select("comex-rank", "Detalhar por", options, options[0][0]);
    const key = state["comex-rank"], partners = key === "country";
    const rows = (partners ? countries : productCodes).map(value => ({
      date, [key]: partners ? value : productName(value),
      ...summarize(selected.filter(row => row[partners ? 0 : 1] === value), ref),
    })).filter(row => row.exports || row.imports)
      .sort((a, b) => (b.exports + b.imports) - (a.exports + a.imports));
    const layout = [[key, headers[key]], ...columns];
    main.append(el("h3", {}, `Composição em ${month(date)}`),
      options.length > 1 ? by : null,
      note("Em US$ milhões FOB, por ordem de exportações mais importações."),
      table(rows.slice(0, 13), layout));
    if (rows.length > 13) main.append(details(`Ver os outros ${rows.length - 13} grupos`, table(rows.slice(13), layout)));
    if (rows.length) main.append(csv("Baixar composição · CSV", rows, "composicao-" + date.slice(0, 7)));
  }
  main.append(details("Fonte e metodologia · Comex Stat",
    note("Exportações por destino e importações por origem. Os maiores parceiros são definidos pela soma desses fluxos no período completo. O saldo é calculado antes do arredondamento."),
    note("Os valores FOB em dólares correntes excluem frete e seguro internacionais. O CSV mantém os valores em dólares inteiros."),
    note("O MDIC usa registros aduaneiros. No balanço de pagamentos, o Banco Central considera a mudança de propriedade econômica entre residentes e não residentes. Os totais podem diferir."),
    note("SH2 agrupa produtos pelos dois primeiros dígitos do Sistema Harmonizado. A diferença entre o total do parceiro e a soma de seus capítulos aparece como “Diferença sem capítulo”."),
    note(`Publicação do MDIC em ${source_updated_at.split("-").reverse().join("/")} · ${period}.`),
    el("a", { href: source_url, target: "_blank", rel: "noopener noreferrer" }, "Consultar o Comex Stat")));
}
