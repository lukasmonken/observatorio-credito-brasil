import { median } from "./bank-rates.js";
import { finite } from "./model.js";

// Nome, unidade, casas decimais, explicação e página da fonte.
export const indicators = {
  inflation: { name: "Inflação", unit: "%", digits: 1,
    text: "Alta média dos preços ao consumidor em relação à média do ano anterior. Difere do IPCA acumulado de janeiro a dezembro." },
  gdp: { name: "Crescimento do PIB", unit: "%", digits: 1, text: "Variação da produção do país no ano, descontada a inflação." },
  income: { name: "PIB por pessoa", unit: "dólares internacionais", digits: 0,
    text: "Produção do ano dividida pela população, ajustada pelo custo de vida de cada país (paridade do poder de compra, a preços de 2021). Não é o salário médio." },
  unemployment: { name: "Desemprego", unit: "% da força de trabalho", digits: 1,
    text: "Estimativa da Organização Internacional do Trabalho, com método único para todos os países. Pode diferir da taxa do IBGE." },
  credit: { name: "Crédito ao setor privado", unit: "% do PIB", digits: 1,
    text: "Empréstimos e outros créditos a famílias e empresas em relação ao tamanho da economia. Um valor maior não é, por si só, melhor nem pior." },
  default: { name: "Inadimplência bancária", unit: "% dos empréstimos", digits: 1,
    text: "Parte dos empréstimos dos bancos classificada como não paga. As regras mudam entre os países. Compare com cautela." },
};
const groups = [["", "Todos"], ["latin", "América Latina"], ["advanced", "Economias avançadas"], ["emerging", "Outros emergentes"]];

// Ano mais recente com dado do Brasil e de pelo menos dois terços dos países.
export function defaultYear({ years, countries, series }, key) {
  const enough = i => finite(series[key].BRA[i]) && countries.filter(c => finite(series[key][c.code][i])).length * 3 >= countries.length * 2;
  const i = years.findLastIndex((_, j) => enough(j));
  return years[i < 0 ? series[key].BRA.findLastIndex(finite) : i];
}

// Países do grupo com o Brasil sempre presente, do maior para o menor valor. Sem dado fica no fim.
export function ranking({ years, countries, series }, key, year, group = "") {
  const i = years.indexOf(year);
  const rows = countries.filter(c => !group || c.group === group || c.code === "BRA").map(({ code, name }) => {
    const values = series[key][code], five = values.slice(Math.max(0, i - 4), i + 1);
    return { code, name, value: values[i], average: five.length === 5 && five.every(finite) ? five.reduce((a, b) => a + b) / 5 : null };
  });
  const known = rows.filter(r => finite(r.value));
  return rows.map(r => ({ ...r, position: finite(r.value) ? 1 + known.filter(o => o.value > r.value).length : null }))
    .sort((a, b) => (a.position ?? 99) - (b.position ?? 99) || a.name.localeCompare(b.name, "pt-BR"));
}

export function renderWorld({ main, data, el, note, select, state, metric, table, details,
  number, download, message, charts, colors, collectionDate }) {
  const dataset = data.world, { years, countries, series, collected_at } = dataset;
  const controls = el("div", { class: "filters" }, select("world-indicator", "Indicador", Object.entries(indicators).map(([key, i]) => [key, i.name])));
  main.append(controls);
  const key = state["world-indicator"], { name, unit, digits, text } = indicators[key];
  const available = years.filter((_, i) => finite(series[key].BRA[i])).reverse();
  controls.append(select("world-date", "Ano", available, defaultYear(dataset, key)), select("world-group", "Comparar com", groups, ""));
  const year = Number(state["world-date"]), rows = ranking(dataset, key, year, state["world-group"]);
  const show = value => number(value, digits), known = rows.filter(r => finite(r.value));
  const brazil = rows.find(r => r.code === "BRA"), others = known.filter(r => r.code !== "BRA");
  const source = "Banco Mundial, " + dataset.indicators[key];
  main.append(el("h3", {}, name + " · " + year), el("div", { class: "kpis" },
    metric("Brasil", show(brazil.value) + (unit.startsWith("%") ? "%" : ""), unit.startsWith("%") ? unit.slice(2) : unit),
    metric("Posição do Brasil", brazil.position + "º de " + known.length, "Do maior para o menor valor"),
    others.length ? metric("País do meio, sem o Brasil", show(median(others.map(r => r.value))) + (unit.startsWith("%") ? "%" : ""), "Metade acima, metade abaixo") : null),
  note(text), el("div", { class: "jobs-table" }, table(rows, [["name", "País"], ["value", name + " (" + unit + ")", show],
    ["average", "Média de 5 anos", show], ["position", "Posição", v => number(v, 0) + "º"]])));
  if (known.length < rows.length) main.append(note("O traço indica país sem dado publicado para " + year + "."));

  const names = countries.filter(c => c.code !== "BRA").map(c => [c.code, c.name]).sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  main.append(el("div", { class: "filters" }, select("world-a", "Primeiro país do histórico", names, "MEX"), select("world-b", "Segundo país do histórico", names, "USA")));
  const chosen = [...new Set(["BRA", state["world-a"], state["world-b"]])].map(code => countries.find(c => c.code === code));
  const history = years.map((y, i) => ({ year: y, ...Object.fromEntries(chosen.map(c => [c.code, series[key][c.code][i]])) }));
  const title = name + " · " + chosen.map(c => c.name).join(", "), period = years[0] + " a " + years.at(-1);
  const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
  const gaps = chosen.filter(c => series[key][c.code].some(v => !finite(v)));
  main.append(el("section", { class: "chart-wrap" }, el("h3", {}, title), plot, note(source + " · " + period + " · " + unit),
    gaps.length ? note("Há anos sem dado publicado para " + gaps.map(c => c.name).join(", ") + ".") : null,
    details("Ver histórico em tabela", table([...history].reverse(), [["year", "Ano", String], ...chosen.map(c => [c.code, c.name, show])]))));
  charts().then(c => c.drawLines(plot, chosen.map((country, i) => ({ name: country.name, color: colors[i], unit, metric: "value",
    rows: years.map((y, j) => ({ date: y + "-01-01", reference_period: String(y), value: series[key][country.code][j] })) })), [unit], {
    title, source, period, asOf: collectionDate(collected_at),
  })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico em tabela.", "error"));
  });

  const headers = { year: "Ano", code: "Código", country: "País", indicator: "Indicador", unit: "Unidade", value: "Valor", source: "Fonte", collected_at: "Coleta" };
  const exported = Object.entries(indicators).flatMap(([id, info]) => countries.flatMap(({ code, name: country }) => years.map((y, i) => ({
    year: y, code, country, indicator: info.name, unit: info.unit, value: series[id][code][i], source: "Banco Mundial, " + dataset.indicators[id], collected_at }))));
  const panel = details("Detalhes técnicos",
    note("Os dados são anuais e têm meses de atraso. O Banco Mundial reúne estatísticas oficiais de cada país e revisa os anos anteriores."),
    note("A lista tem o Brasil e outras 20 economias, escolhidas pelo tamanho ou pela proximidade. A posição vale só dentro dessa lista, não no mundo. A zona do euro inclui a Alemanha."),
    note("Os números podem diferir dos indicadores brasileiros deste site, que usam conceitos e datas próprios do Banco Central e do IBGE."),
    note("A média de 5 anos termina no ano escolhido e só aparece com os cinco valores publicados. Coleta em " + collectionDate(collected_at).split("-").reverse().join("/") + "."),
    el("div", { class: "actions" }, el("a", { href: "https://data.worldbank.org/indicator/" + dataset.indicators[key] + "?locations=BR",
      target: "_blank", rel: "noopener" }, name + " no Banco Mundial")));
  panel.className = "technical-details";
  main.append(download("Baixar todos os países e indicadores · CSV", exported, "comparacao-paises.csv", undefined, k => headers[k]), panel);
}
