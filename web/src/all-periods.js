// Todos os governos e todas as recessões lado a lado, em ordem de data e com a mesma conta para cada um.
import { accountingChange, cycleSource, hasAccountingChange, recessions } from "./credit-context.js";
import { availableGovernments, comparePeriods, measures, monthsText } from "./periods.js";
import { amount, colors, finite, monthDate, monthNumber, number } from "./model.js";

// Dias de posse e de saída. Os meses usados nas contas são os inteiros, definidos em periods.js.
export const terms = {
  "dilma-1": ["2011-01-01", "2015-01-01"], "dilma-2": ["2015-01-01", "2016-05-12"], temer: ["2016-05-12", "2019-01-01"],
  bolsonaro: ["2019-01-01", "2023-01-01"], "lula-3": ["2023-01-01", "2027-01-05"], "mandato-2027": ["2027-01-05"],
};
// O fim em credit-context.js é o primeiro mês depois da recessão.
export const downturns = recessions.map(({ start, end }) => {
  const last = monthDate(monthNumber(end) - 1);
  return { id: start.slice(0, 4), start, end: last, name: "Recessão de " + [...new Set([start.slice(0, 4), last.slice(0, 4)])].join(" a ") };
});

// Taxas de inflação e índices de atividade se acumulam. As demais medidas têm início, fim e média.
export const accumulates = code => ["compound", "growth"].includes(measures.find(m => m.code === code)?.method);
export function periodSummary(data, code, range) {
  const { error, periods } = comparePeriods(data, code, [range, range], "full");
  if (error) return { name: range.name, error };
  const [p] = periods, quarterly = measures.find(m => m.code === code).quarterly, months = p.count * (quarterly ? 3 : 1);
  const base = { name: range.name, start: p.start, end: p.end, months, partial: p.partial };
  if (accumulates(code)) return { ...base, total: p.summary,
    // Menos de um ano não vira taxa anual: a conta repetiria poucos meses como se durassem o ano todo.
    yearly: months < 12 ? null : 100 * ((1 + p.summary / 100) ** (12 / months) - 1) };
  const values = p.rows.map(r => r.original);
  return { ...base, first: values[0], last: values.at(-1), mean: values.reduce((a, b) => a + b, 0) / values.length };
}

// Falta de dados tem dois motivos: a série começa depois do período ou o período acabou de começar.
const waiting = "ainda sem dados suficientes deste indicador.";
export function missingNotes(rows, first) {
  const listed = open => rows.filter(r => r.error && !!r.open === open).map(r => r.name).join(" e ");
  const past = listed(false), current = listed(true);
  return [past && past + ": sem todos os dados na base, que começa em " + first + ".", current && current + ": " + waiting].filter(Boolean);
}

const names = { 433: "IPCA", 432: "Meta Selic", 22109: "PIB", 24364: "IBC-Br", 24369: "Desocupação", 3698: "Dólar", 13762: "Dívida bruta", 4513: "Dívida líquida",
  20622: "Crédito em relação ao PIB", 21084: "Inadimplência das famílias", 188: "INPC", 189: "IGP-M" };

export function renderAllPeriods(main, data, view, { el, state, select, note, month, details, charts, table, download, message, link }) {
  const crises = view === "crises", day = date => date ? date.split("-").reverse().join("/") : "—";
  const list = crises ? downturns : availableGovernments(data.rows).reverse(), first = crises ? "Recessão" : "Governo";
  main.append(el("div", { class: "filters period-filters" }, select("period-code", "Indicador", measures.map(m => [m.code, names[m.code]]), 433)));
  const code = Number(state["period-code"]), spec = data.catalog.find(s => s.code === code), measure = measures.find(m => m.code === code);
  if (!spec) { main.append(message("Indicador indisponível nesta coleta.")); return; }
  const rows = list.map(p => ({ id: p.id, open: p.open, ...periodSummary(data, code, p) }));
  const digits = code === 3698 ? 4 : 2, show = v => finite(v) ? number(v, digits) : "—", unit = spec.unit.startsWith("%") ? "%" : spec.unit;
  const signed = v => finite(v) ? (v > 0 ? "+" : v < 0 ? "−" : "") + number(Math.abs(v)) : "—";
  const columns = accumulates(code) ? [["total", "Acumulado (%)", signed], ["yearly", "Por ano (%)", signed]]
    : [["first", "No início (" + unit + ")", show], ["last", "No fim (" + unit + ")", show], ["mean", "Média (" + unit + ")", show]];
  main.append(el("h3", {}, names[code] + (crises ? " em cada recessão" : " em cada governo")),
    el("div", { class: "jobs-table" }, table(rows, [["name", first], ...columns])),
    note(measure.method === "compound" ? "O acumulado depende da duração de cada período. Para comparar períodos diferentes, use a coluna por ano, que é a média equivalente em 12 meses."
      : measure.method === "growth" ? "É a variação do volume, sem o efeito dos preços e da época do ano. O acumulado depende da duração. A coluna por ano é a média equivalente em 12 meses."
        + (measure.quarterly && !crises ? " O PIB usa só trimestres inteiros. O 2º trimestre de 2016 fica fora, porque teve dois governos." : "")
      : "No início e no fim são o primeiro e o último " + (measure.rolling ? "trimestre móvel" : "mês") + " de cada período. Na média, todos têm o mesmo peso."));
  const partial = rows.filter(r => r.partial);
  main.append(...missingNotes(rows, month(data.rows.filter(r => r.code === code).map(r => r.date).sort()[0])).map(text => note(text)));
  if (partial.length) main.append(note(partial.map(r => r.name + ": dados até " + month(r.end)).join(". ") + "."));
  if (rows.some(r => finite(r.total) && !finite(r.yearly))) main.append(note("Períodos com menos de 12 meses não têm taxa por ano."));
  if (hasAccountingChange(code) && rows.some(r => r.end >= accountingChange.date)) main.append(el("a", { class: "methodology-break", href: accountingChange.source, target: "_blank", rel: "noopener" },
    accountingChange.label + " · Os valores a partir daí não são comparáveis com os anteriores."));

  // O gráfico mostra a série inteira, sem recortar nem destacar um período.
  const metric = measure.method === "compound" ? "inflation12" : "original", start = "2011-01-01";
  const owner = date => list.find(p => p.start <= date && date <= p.end)?.name;
  const history = data.rows.filter(r => r.code === code && r.date >= start).sort((a, b) => a.date.localeCompare(b.date))
    .map(r => ({ date: r.date, value: r[metric], reference_period: month(r.date) + (owner(r.date) ? " · " + owner(r.date) : "") }));
  const title = names[code] + (metric === "inflation12" ? " em 12 meses" : ""), lineUnit = metric === "inflation12" ? "%" : spec.unit;
  const source = "BCB/SGS " + code, period = month(history[0].date) + " a " + month(history.at(-1).date);
  const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
  const dividers = crises ? undefined : { label: "Linhas verticais: trocas de governo", dates: list.slice(1).map(p => terms[p.id][0]) };
  main.append(el("section", { class: "chart-wrap" }, el("h3", {}, title), plot,
    note(source + " · " + period + " · " + (crises ? "Faixas cinza: recessões, segundo o CODACE" : dividers.label)),
    details("Ver histórico em tabela", table([...history].reverse(), [["reference_period", "Referência"], ["value", title + " (" + lineUnit + ")", show]]))));
  charts().then(c => c.drawLines(plot, [{ name: title, color: colors[0], unit: lineUnit, metric: "value", rows: history }], [lineUnit], {
    title, source, period, asOf: data.manifest.as_of, dividers, recessions: crises ? recessions : undefined,
  })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico em tabela.", "error"));
  });

  main.append(el("h3", {}, "Datas"), el("div", { class: "jobs-table" }, table(list.map(p => crises
    ? { name: p.name, from: month(p.start), to: month(p.end), used: monthsText(monthNumber(p.end) - monthNumber(p.start) + 1) }
    : { name: p.name, from: day(terms[p.id][0]), to: day(terms[p.id][1]), used: String(monthNumber(p.end) - monthNumber(p.start) + 1) }),
  [["name", first], ["from", "Início"], ["to", "Fim"], ["used", crises ? "Duração" : "Meses inteiros"]])),
  crises ? note("As datas são do CODACE, comitê da Fundação Getulio Vargas que define quando uma recessão começa e termina. Ele trabalha com trimestres inteiros e pode levar anos para anunciar.")
    : note("As contas usam só meses inteiros. Maio de 2016 fica fora, porque teve dois governos. Dilma Rousseff foi afastada em 12/05/2016 e perdeu o mandato em 31/08/2016. Michel Temer governou como interino entre as duas datas."
      + (list.some(p => p.id === "mandato-2027") ? " Janeiro de 2027 conta para o mandato que começou no dia 5." : "")),
  note(crises ? "Os números descrevem cada período e não apontam a causa da recessão." : "Os números descrevem cada período e não medem o efeito de um governo. Decisões anteriores, a economia mundial e outros fatores também pesam."));

  const headers = { kind: "Tipo", name: "Período", code: "SGS", indicator: "Indicador", unit: "Unidade", start: "Primeiro mês usado", end: "Último mês usado", months: "Meses",
    total: "Acumulado (%)", yearly: "Por ano (%)", first: "No início", last: "No fim", mean: "Média", caveat: "Observação", source: "Fonte" };
  const exported = measures.flatMap(m => { const s = data.catalog.find(x => x.code === m.code);
    return s ? list.map(p => { const r = periodSummary(data, m.code, p); return { kind: first, name: p.name, code: m.code, indicator: names[m.code], unit: accumulates(m.code) ? "%" : s.unit,
      ...Object.fromEntries(["start", "end", "months", "total", "yearly", "first", "last", "mean"].map(k => [k, r[k] ?? null])),
      caveat: (r.error && p.open ? waiting[0].toUpperCase() + waiting.slice(1) : r.error) || (hasAccountingChange(m.code) && r.end >= accountingChange.date ? accountingChange.label : null), source: "BCB/SGS " + m.code }; }) : []; });
  const panel = details("Como as contas são feitas",
    note("A regra é a mesma para todos os períodos, que aparecem em ordem de data. A base do site começa em 2010. Por isso, a lista de governos começa em 2011 e a de recessões, em 2014."),
    note("Inflação: soma composta das taxas mensais. PIB e IBC-Br: do último valor antes do período até o último valor dentro dele. O PIB usa só trimestres inteiros."),
    note("Por ano = (1 + acumulado) elevado a 12 ÷ número de meses − 1."),
    el("div", { class: "actions" }, link("Série " + source, spec.source_url), ...(crises ? [link("CODACE · FGV IBRE", cycleSource)] : [
      link("Mandatos · Casa Civil", "https://www.gov.br/casacivil/pt-br/acesso-a-informacao/receitas-e-despesas/acervos-de-mandatos-presidenciais-encerrados"),
      link("Mudança de 2016 · Senado", "https://www12.senado.leg.br/noticias/materias/2016/08/31/dilma-rousseff-perde-o-mandato-e-temer-e-confirmado-presidente"),
      link("Posse em 5 de janeiro de 2027 · Emenda 111", "https://planalto.gov.br/ccivil_03/constituicao/emendas/emc/emc111.htm")])));
  panel.className = "technical-details";
  main.append(download("Baixar os 12 indicadores · CSV", exported, crises ? "recessoes.csv" : "governos.csv", undefined, k => headers[k]), panel);
}
