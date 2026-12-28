import { position } from "./compare-states.js";
import { finite } from "./model.js";

// Variação, em %, da soma de `months` meses até o mês `i` sobre a soma do mesmo tamanho `lag` meses antes.
export function growth(values, i, months, lag) {
  const sum = end => values.slice(end - months + 1, end + 1).reduce((a, b) => a + b, 0);
  return i - lag - months + 1 < 0 ? null : 100 * (sum(i) / sum(i - lag) - 1);
}

export function retailRow({ series, dates }, id, i) {
  const { volume, adjusted, revenue } = series;
  return { twelve: growth(volume[id], i, 12, 12), year: growth(volume[id], i, Number(dates[i].slice(5, 7)), 12),
    before: growth(volume[id], i, 1, 12), month: growth(adjusted[id], i, 1, 1), revenue: growth(revenue[id], i, 12, 12) };
}

export function retailRows(dataset, i) {
  const [brazil, ...states] = dataset.places.map(({ id, name }) => ({ id, name, ...retailRow(dataset, id, i) }));
  return { brazil, states: states.sort((a, b) => b.twelve - a.twelve || a.name.localeCompare(b.name, "pt-BR")) };
}

export function renderStateRetail({ main, data, el, note, select, state, metric, table, details,
  number, month, download, message, charts, colors, collectionDate }) {
  const dataset = data.state_retail, { dates, places } = dataset, first = 23, last = dates.length - 1;
  const names = places.slice(1).map(p => [p.id, p.name]).sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  // Antes do 24º mês não há 12 meses anteriores para comparar.
  main.append(el("div", { class: "filters" }, select("retail-state", "Estado", names, "SP"),
    select("retail-date", "Mês", dates.slice(first).reverse().map(d => [d, month(d)]), dates[last])));
  const i = dates.indexOf(state["retail-date"]), { brazil, states } = retailRows(dataset, i), me = states.find(s => s.id === state["retail-state"]);
  // Uma casa decimal, como o IBGE divulga. Zero não leva sinal.
  const signed = v => { if (!finite(v)) return "—"; const text = number(Math.abs(v), 1); return (text === number(0, 1) ? "" : v > 0 ? "+" : "−") + text; };
  const country = key => "Brasil: " + signed(brazil[key]) + "%", year = dates[i].slice(0, 4);
  main.append(el("h3", {}, me.name + " · " + month(dates[i])), el("div", { class: "kpis" },
    metric("Vendas em 12 meses", signed(me.twelve) + "%", country("twelve") + " · " + position(states, "twelve", me.twelve) + "º entre os estados"),
    metric("Contra " + month(dates[i - 12]), signed(me.before) + "%", country("before")),
    metric("Contra " + month(dates[i - 1]), signed(me.month) + "%", country("month") + " · Sem efeitos da época do ano")),
  note("Mostra se as lojas venderam mais ou menos, sem o efeito dos preços. Em 12 meses, o valor vendido no estado variou " + signed(me.revenue) + "%, já com a alta dos preços."));

  main.append(el("h3", {}, "Vendas nos 27 estados · " + month(dates[i])), el("div", { class: "jobs-table" }, table([brazil, ...states], [["name", "Estado"],
    ["twelve", "12 meses (%)", signed], ["year", "No ano (%)", signed], ["before", "1 ano antes (%)", signed], ["month", "1 mês antes (%)", signed]])),
  note("“No ano” compara de janeiro a " + month(dates[i]) + " com os mesmos meses de " + (year - 1) + ". A pesquisa não informa valores em reais. Por isso, mostra quem cresceu mais, e não quem vende mais."));

  const metrics = { twelve: ["Vendas em 12 meses", "%", "% sobre os 12 meses anteriores", 1], index: ["Nível das vendas", "2022 = 100", "Média de 2022 = 100, sem efeitos da época do ano", 1],
    revenue: ["Valor vendido em 12 meses", "%", "% sobre os 12 meses anteriores, com a alta dos preços", 1] };
  main.append(el("div", { class: "filters" }, select("retail-metric", "Histórico", Object.entries(metrics).map(([k, [name]]) => [k, name]), "twelve"),
    select("retail-other", "Comparar com", [["BR", "Brasil"], ...names], "BR")));
  const key = state["retail-metric"], [name, unit, caption, digits] = metrics[key];
  const chosen = [...new Set([me.id, state["retail-other"]])].map(id => places.find(p => p.id === id)), from = key === "index" ? 0 : first;
  const value = (id, j) => key === "index" ? dataset.series.adjusted[id][j] : growth(dataset.series[key === "revenue" ? "revenue" : "volume"][id], j, 12, 12);
  const lines = chosen.map(p => ({ ...p, rows: dates.slice(from).map((date, j) => ({ date, value: value(p.id, from + j) })) }));
  const title = name + " · " + chosen.map(p => p.name).join(" e "), period = month(dates[from]) + " a " + month(dates[last]), source = "IBGE, Pesquisa Mensal de Comércio";
  const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
  const show = key === "index" ? v => number(v, digits) : signed;
  main.append(el("section", { class: "chart-wrap" }, el("h3", {}, title), plot, note(source + " · " + period + " · " + caption),
    details("Ver histórico em tabela", table(lines[0].rows.map((r, j) => ({ date: r.date, ...Object.fromEntries(lines.map(l => [l.id, l.rows[j].value])) })).reverse(),
      [["date", "Mês", month], ...lines.map(l => [l.id, l.name + " (" + unit + ")", show])]))));
  charts().then(c => c.drawLines(plot, lines.map((l, k) => ({ name: l.name, color: colors[k], unit, metric: "value", rows: l.rows })), [unit], {
    title, source, period, asOf: collectionDate(dataset.collected_at),
  })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico em tabela.", "error"));
  });

  const headers = { date: "Mês", id: "Sigla", name: "Localidade", volume: "Volume de vendas (2022 = 100)", adjusted: "Volume com ajuste sazonal (2022 = 100)",
    nominal: "Receita nominal (2022 = 100)", twelve: "Vendas em 12 meses (%)", year: "Vendas no ano (%)", before: "Contra o mesmo mês do ano anterior (%)",
    month: "Contra o mês anterior, com ajuste sazonal (%)", revenue: "Receita nominal em 12 meses (%)", source: "Fonte" };
  const { volume, adjusted, revenue } = dataset.series;
  const exported = dates.flatMap((date, j) => places.map(({ id, name }) => ({ date, id, name, volume: volume[id][j], adjusted: adjusted[id][j], nominal: revenue[id][j],
    ...retailRow(dataset, id, j), source })));
  const panel = details("Detalhes técnicos",
    note("Vendas são o volume do comércio varejista. A comparação com o mês anterior usa o índice com ajuste sazonal, que desconta o que se repete todo ano, como o Natal."),
    note("Veículos, material de construção e atacado de alimentos ficam fora. O IBGE os acompanha no varejo ampliado. A pesquisa cobre empresas com 20 ou mais pessoas ocupadas."),
    note("O site calcula as variações com os índices do IBGE e só aceita uma coleta quando a variação em 12 meses bate com a publicada. O IBGE revisa os meses anteriores."),
    note("O mês sai cerca de 45 dias depois. Coleta em " + collectionDate(dataset.collected_at).split("-").reverse().join("/") + ", com dados até " + month(dates[last]) + "."),
    el("div", { class: "actions" }, el("a", { href: "https://sidra.ibge.gov.br/tabela/8880", target: "_blank", rel: "noopener" }, "IBGE · Tabela 8880")));
  panel.className = "technical-details";
  main.append(el("div", { class: "actions" }, el("a", { class: "text-link", href: "#comparison?v=1&comparison-view=portrait&portrait-state=" + me.id }, "Ver o retrato do estado")),
    download("Baixar os 27 estados, todos os meses · CSV", exported, "comercio-estados.csv", undefined, k => headers[k]), panel);
}
