import { finite } from "./model.js";
import { laborPeriod } from "./labor.js";

const measures = {
  informality: { name: "Informalidade", unit: "% das pessoas ocupadas", month: 8513, quarter: 8529 },
  underuse: { name: "Subutilização", unit: "% da força de trabalho ampliada", month: 6441, quarter: 4099 },
  discouraged: { name: "Desalento", unit: "% da força de trabalho ou desalentada", month: 6807, quarter: 6813 },
};
const keys = Object.keys(measures);
const sidra = table => "https://sidra.ibge.gov.br/tabela/" + table;
const quarterName = q => q.slice(-1) + "º trimestre de " + q.slice(0, 4);
const quarterMonth = q => q.slice(0, 4) + "-" + String(3 * Number(q.slice(-1))).padStart(2, "0") + "-01";

export function renderInformality({ main, data, el, note, select, state, metric, table, details,
  number, month, download, message, charts, colors, collectionDate }) {
  const { dates, quarters, series: { rates, people, places }, collected_at } = data.informality;
  const one = value => finite(value) ? number(value, 1) : "—";
  const signed = value => finite(value) ? (value > 0 ? "+" : "") + number(value, 1) : "—";
  const change = (values, i, back) => i >= back && finite(values[i]) && finite(values[i - back])
    ? Number((values[i] - values[i - back]).toFixed(1)) : null;
  // A taxa de informalidade começa em dezembro de 2015. As opções começam onde as três existem.
  const complete = dates.filter((_, i) => keys.every(k => finite(rates[k][i])));
  main.append(el("div", { class: "filters" },
    select("informal-date", "Trimestre móvel", complete.reverse().map(d => [d, laborPeriod(d)])),
    select("informal-metric", "Medida", keys.map(k => [k, measures[k].name]))));
  const i = dates.indexOf(state["informal-date"]), key = state["informal-metric"], chosen = measures[key];
  main.append(el("h3", {}, "Brasil · " + laborPeriod(dates[i])),
    el("div", { class: "kpis" }, ...keys.map(k => {
      const before = rates[k][i - 12];
      return metric(measures[k].name, one(rates[k][i]) + "%", number(people[k][i] / 1000, 1) + " milhões de pessoas" +
        (finite(before) ? " · Um ano antes: " + one(before) + "%" : ""));
    })),
    note("Informalidade: parte das pessoas ocupadas que trabalha sem carteira, sem CNPJ ou ajudando a família sem salário. Subutilização: pessoas sem trabalho, com menos horas do que gostariam ou que poderiam trabalhar. Desalento: pessoas que gostariam de trabalhar, mas desistiram de procurar. Quem está em desalento também conta na subutilização."));

  const draw = (rows, lines, title, source, period, table) => {
    const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
    main.append(el("section", { class: "chart-wrap" }, el("h3", {}, title), plot, note(source + " · " + period + " · " + chosen.unit), table));
    charts().then(c => c.drawLines(plot, lines.map(([name, metricKey], j) => ({
      name, color: colors[j], unit: "%", metric: metricKey, rows })), ["%"], {
      title, subtitle: chosen.unit, source, period, asOf: collectionDate(collected_at),
    })).catch(() => {
      if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico em tabela.", "error"));
    });
  };
  const first = rates[key].findIndex(finite);
  const history = dates.slice(first, i + 1).map((date, j) => ({ date, reference_period: laborPeriod(date), value: rates[key][first + j] }));
  draw(history, [["Brasil", "value"]], chosen.name + " no Brasil", "IBGE, tabela " + chosen.month,
    month(dates[first]) + " a " + month(dates[i]),
    details("Ver histórico em tabela", table([...history].reverse(), [["reference_period", "Trimestre móvel"], ["value", chosen.name + " (%)", one]])));

  const states = places.filter(p => p.level === "N3"), regions = places.filter(p => p.level === "N2");
  const brazil = places.find(p => p.level === "N1");
  const label = p => p.level === "N2" ? "Região " + p.name : p.name;
  main.append(el("div", { class: "filters" },
    select("informal-quarter", "Trimestre dos estados", [...quarters].reverse().map(q => [q, quarterName(q)])),
    select("informal-place", "Estado ou região do histórico", [...states].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      .concat(regions).map(p => [p.level + "-" + p.code, label(p)]), "N3-35")));
  const q = quarters.indexOf(state["informal-quarter"]);
  const at = p => ({ name: p.name, ...Object.fromEntries(keys.map(k => [k, p[k][q]])), change: change(p[key], q, 4) });
  const byMeasure = (a, b) => b[key] - a[key] || a.name.localeCompare(b.name, "pt-BR");
  const columns = [...[key, ...keys.filter(k => k !== key)].map(k => [k, measures[k].name + " (%)", one]),
    ["change", chosen.name + " em 12 meses (p.p.)", signed]];
  main.append(el("h3", {}, chosen.name + " por estado · " + quarterName(quarters[q])),
    note("No Brasil, " + one(brazil[key][q]) + "%. Os estados têm um resultado por trimestre do ano."),
    el("div", { class: "states-table" }, table(states.map(at).sort(byMeasure), [["name", "Estado"], ...columns]),
      details("Ver por região", table(regions.map(at).sort(byMeasure), [["name", "Região"], ...columns]))));
  const place = places.find(p => p.level + "-" + p.code === state["informal-place"]);
  const local = quarters.slice(0, q + 1).map((quarter, j) => ({ date: quarterMonth(quarter), reference_period: quarterName(quarter),
    value: place[key][j], brazil: brazil[key][j] }));
  draw(local, [[label(place), "value"], ["Brasil", "brazil"]], chosen.name + " · " + label(place), "IBGE, tabela " + chosen.quarter,
    quarterName(quarters[0]) + " a " + quarterName(quarters[q]),
    details("Ver histórico em tabela", table([...local].reverse(), [["reference_period", "Trimestre"],
      ["value", label(place) + " (%)", one], ["brazil", "Brasil (%)", one]])));

  const headers = { quarter: "Trimestre", level: "Nível", code: "Código IBGE", place: "Localidade", period: "Trimestre móvel",
    ...Object.fromEntries(keys.flatMap(k => [[k, measures[k].name + " (%)"], [k + "_people", measures[k].name + " (mil pessoas)"]])),
    source: "Fonte", collected_at: "Coleta" };
  const rename = k => headers[k];
  const national = dates.slice(0, i + 1).map((date, j) => ({ period: laborPeriod(date),
    ...Object.fromEntries(keys.flatMap(k => [[k, rates[k][j]], [k + "_people", people[k][j]]])),
    source: "IBGE, PNAD Contínua, tabelas 8513, 6441, 6807, 8501 e 6438", collected_at }));
  const territorial = quarters.slice(0, q + 1).flatMap((quarter, j) => places.map(p => ({ quarter: quarterName(quarter),
    level: { N1: "Brasil", N2: "Região", N3: "Estado" }[p.level], code: p.code, place: p.name,
    ...Object.fromEntries(keys.map(k => [k, p[k][j]])), source: "IBGE, PNAD Contínua, tabelas 8529, 4099 e 6813", collected_at })));
  const panel = details("Detalhes técnicos",
    note("Os dados do Brasil são de trimestres móveis: três meses terminados no mês indicado. Referências seguidas compartilham dois meses. Nos estados, o IBGE divulga trimestres do ano. As duas séries não têm ajuste sazonal."),
    note("Cada taxa usa um total diferente: informalidade, " + measures.informality.unit + "; subutilização, " + measures.underuse.unit +
      "; desalento, " + measures.discouraged.unit + ". Por isso, não some as três."),
    note("São estimativas por amostra, para pessoas de 14 anos ou mais. Diferenças pequenas entre períodos ou estados podem não ser reais, principalmente nos estados com menos população."),
    note("A informalidade começa no trimestre terminado em dezembro de 2015. O IBGE não publica a subutilização dos trimestres terminados em outubro e novembro de 2015, e o gráfico mantém esse intervalo vazio. Coleta em " +
      collectionDate(collected_at).split("-").reverse().join("/") + "."),
    el("div", { class: "actions" }, ...keys.flatMap(k => [measures[k].month, measures[k].quarter].map((t, j) =>
      el("a", { href: sidra(t), target: "_blank", rel: "noopener" }, measures[k].name + (j ? " por estado" : "") + " · Tabela " + t)))));
  panel.className = "technical-details";
  main.append(el("div", { class: "actions" },
    download("Baixar Brasil · CSV", national, "informalidade-brasil-" + dates[i].slice(0, 7) + ".csv", undefined, rename),
    download("Baixar estados e regiões · CSV", territorial, "informalidade-estados-" + quarters[q] + ".csv", undefined, rename)), panel);
}
