import { position } from "./compare-states.js";
import { finite } from "./model.js";

export const sectors = {
  farming: "Agropecuária", mining: "Petróleo, minério e outras extrações", manufacturing: "Indústria de transformação",
  construction: "Construção", utilities: "Energia, água e esgoto", trade: "Comércio e oficinas",
  transport: "Transporte e correio", information: "Informação e comunicação", finance: "Bancos e seguros",
  real_estate: "Atividades imobiliárias", public: "Governo, com educação e saúde públicas", other: "Outros serviços",
};
const sum = values => values.reduce((a, b) => a + b, 0);

// Parte de cada atividade no valor produzido, da maior para a menor. Fica vazia sem o ano completo na fonte.
export function sectorRows(dataset, id, year) {
  const i = dataset.sector_years.indexOf(year);
  if (i < 0) return [];
  const all = dataset.places.map(p => p.id), value = (key, ids) => sum(ids.map(s => dataset.sectors[key][s][i]));
  const total = ids => sum(Object.keys(sectors).map(key => value(key, ids))), [own, country] = [total([id]), total(all)];
  return Object.entries(sectors).map(([key, name]) => ({ key, name, share: 100 * value(key, [id]) / own, brazil: 100 * value(key, all) / country }))
    .sort((a, b) => b.share - a.share);
}

// PIB em R$ milhões. O Brasil é a soma dos estados, com a população usada em cada um deles.
export function gdpRows(dataset, year) {
  const i = dataset.years.indexOf(year), { gdp, per_capita, places } = dataset;
  const total = sum(places.map(p => gdp[p.id][i])), people = sum(places.map(p => gdp[p.id][i] / per_capita[p.id][i]));
  const brazil = { id: "BR", name: "Brasil", gdp: total, share: 100, per_capita: total / people, relative: 0 };
  const states = places.map(({ id, name }) => ({ id, name, gdp: gdp[id][i], share: 100 * gdp[id][i] / total, per_capita: per_capita[id][i],
    relative: 100 * (per_capita[id][i] / brazil.per_capita - 1), main: sectorRows(dataset, id, year)[0]?.name ?? null }));
  return { brazil, states: states.sort((a, b) => b.gdp - a.gdp) };
}

export function renderStateGdp({ main, data, el, note, select, state, metric, table, details,
  number, download, message, charts, colors, collectionDate }) {
  const dataset = data.state_gdp, { years, places } = dataset, first = years[0], last = years.at(-1);
  const names = places.map(p => [p.id, p.name]).sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  main.append(el("div", { class: "filters" }, select("gdp-state", "Estado", names, "SP"), select("gdp-year", "Ano", [...years].reverse(), last)));
  const year = Number(state["gdp-year"]), { brazil, states } = gdpRows(dataset, year), me = states.find(s => s.id === state["gdp-state"]);
  const one = v => number(v, 1), billions = v => number(v / 1000, 1), money = v => "R$ " + number(v, 0);
  const signed = v => (v > 0 ? "+" : v < 0 ? "−" : "") + one(Math.abs(v));
  const part = v => one(Math.abs(v) < 0.05 ? 0 : v);
  const place = key => position(states, key, me[key]) + "º entre os estados";
  const change = me.share - gdpRows(dataset, first).states.find(s => s.id === me.id).share;
  main.append(el("h3", {}, me.name + " · " + year), el("div", { class: "kpis" },
    metric("PIB do estado", "R$ " + billions(me.gdp) + " bi", place("gdp")),
    metric("Parte no PIB do Brasil", number(me.share) + "%", year > first ? (change > 0 ? "+" : change < 0 ? "−" : "") + number(Math.abs(change)) + " p.p. desde " + first : place("share")),
    metric("PIB por habitante", money(me.per_capita), "Brasil: " + money(brazil.per_capita) + " · " + place("per_capita"))),
  note("O PIB é o valor de tudo o que foi produzido no estado em um ano. Por habitante, não é o salário nem a renda das pessoas: parte do que se produz ali vai para empresas, governos e outros lugares."));

  const parts = sectorRows(dataset, me.id, year);
  main.append(el("h3", {}, "O que o estado produz"), parts.length
    ? el("div", { class: "jobs-table" }, table(parts, [["name", "Atividade"], ["share", me.name + " (%)", part], ["brazil", "Brasil (%)", part]]))
    : note("O IBGE publica todas as atividades nesta base a partir de " + dataset.sector_years[0] + "."),
  parts.length ? note("Parte de cada atividade no valor produzido, sem os impostos.") : null);

  main.append(el("h3", {}, "Os 27 estados em " + year), el("div", { class: "jobs-table" }, table(states, [["name", "Estado"], ["gdp", "PIB (R$ bi)", billions],
    ["share", "Parte do Brasil (%)", number], ["per_capita", "Por habitante (R$)", v => number(v, 0)], ["relative", "Diferença para o Brasil (%)", signed]])));

  const metrics = { share: ["Parte no PIB do Brasil", "%", 2], gdp: ["PIB em valores da época", "R$ bi", 1] };
  main.append(el("div", { class: "filters" }, select("gdp-metric", "Histórico", Object.entries(metrics).map(([k, [name]]) => [k, name]), "share"),
    select("gdp-other", "Comparar com", [["", "Nenhum"], ...names], "")));
  const key = state["gdp-metric"], [name, unit, digits] = metrics[key];
  const chosen = [...new Set([me.id, state["gdp-other"]].filter(Boolean))].map(id => places.find(p => p.id === id));
  const all = years.map(y => gdpRows(dataset, y).states);
  const read = id => all.map(list => { const row = list.find(s => s.id === id); return key === "gdp" ? row.gdp / 1000 : row.share; });
  const lines = chosen.map(p => ({ ...p, values: read(p.id) })), show = v => finite(v) ? number(v, digits) : "—";
  const title = name + " · " + chosen.map(p => p.name).join(" e "), period = first + " a " + last, source = "IBGE, Sistema de Contas Regionais";
  const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
  main.append(el("section", { class: "chart-wrap" }, el("h3", {}, title), plot, note(source + " · " + period + " · " + unit),
    key === "gdp" ? note("Os valores não descontam a inflação. Para ver se o estado ganhou ou perdeu espaço, use a parte no PIB do Brasil.") : null,
    details("Ver histórico em tabela", table(years.map((y, i) => ({ year: y, ...Object.fromEntries(lines.map(l => [l.id, l.values[i]])) })).reverse(),
      [["year", "Ano", String], ...lines.map(l => [l.id, l.name + " (" + unit + ")", show])]))));
  charts().then(c => c.drawLines(plot, lines.map((line, i) => ({ name: line.name, color: colors[i], unit, metric: "value",
    rows: years.map((y, j) => ({ date: y + "-01-01", reference_period: String(y), value: line.values[j] })) })), [unit], {
    title, source, period, asOf: collectionDate(dataset.collected_at),
  })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico em tabela.", "error"));
  });

  const headers = { year: "Ano", id: "Sigla", name: "Localidade", gdp: "PIB (R$ milhões)", share: "Parte no PIB do Brasil (%)", per_capita: "PIB por habitante (R$)",
    relative: "PIB por habitante em relação ao Brasil (%)", ...Object.fromEntries(Object.entries(sectors).map(([k, label]) => [k, label + " (% do valor produzido)"])), source: "Fonte" };
  const exported = years.flatMap(y => { const { brazil: country, states: list } = gdpRows(dataset, y);
    return [country, ...list].map(row => { const shares = sectorRows(dataset, row.id === "BR" ? me.id : row.id, y);
      return { year: y, id: row.id, name: row.name, gdp: row.gdp, share: row.share, per_capita: row.per_capita, relative: row.relative,
        ...Object.fromEntries(Object.keys(sectors).map(k => [k, shares.find(s => s.key === k)?.[row.id === "BR" ? "brazil" : "share"] ?? null])), source }; }); });
  const panel = details("Detalhes técnicos",
    note("Não compare o PIB por habitante de um ano com o de outro nesta base. O IBGE usou o Censo em 2022 e 2023 e as estimativas anuais nos outros anos. A população do Rio de Janeiro usada na conta, por exemplo, sobe 7% entre 2023 e 2024 só por isso. Entre estados no mesmo ano, a comparação vale."),
    note("O Brasil é a soma dos 27 estados. O PIB por habitante do país usa a mesma população dos estados e pode diferir do valor das Contas Nacionais em anos anteriores."),
    note("O valor de uma atividade pode ficar negativo quando os custos passam da produção, como na extração mineral do Amapá em 2022."),
    note("Os valores são da época, sem descontar a inflação. A posição vai do maior para o menor valor. O 1º lugar não significa melhor nem pior."),
    note("O resultado sai cerca de dois anos depois, em geral em novembro. O IBGE pode revisar anos anteriores. Coleta em " + collectionDate(dataset.collected_at).split("-").reverse().join("/") + "."),
    el("div", { class: "actions" }, el("a", { href: "https://www.ibge.gov.br/estatisticas/economicas/contas-nacionais/9054-contas-regionais-do-brasil.html", target: "_blank", rel: "noopener" }, "IBGE · Contas Regionais do Brasil")));
  panel.className = "technical-details";
  main.append(el("div", { class: "actions" }, el("a", { class: "text-link", href: "#comparison?v=1&comparison-view=portrait&portrait-state=" + me.id }, "Ver o retrato do estado")),
    download("Baixar os 27 estados, todos os anos · CSV", exported, "pib-estados.csv", undefined, k => headers[k]), panel);
}
