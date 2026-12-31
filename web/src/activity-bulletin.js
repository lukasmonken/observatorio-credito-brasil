// Boletim de PIB e atividade. A página e o PDF usam os mesmos valores.
import { editionCount, indexRows, monthName } from "./bulletin-data.js";
import { signed } from "./fiscal-bulletin.js";
import { finite, monthDate, monthNumber, number } from "./model.js";
import { shareHash } from "./share.js";
import { gdpRows } from "./state-gdp.js";
import { retailRows } from "./state-retail.js";

export const activityFile = date => "boletim/atividade-" + date.slice(0, 7) + ".pdf";
const gdp = 22099, adjustedGdp = 22109, monthly = 24363, adjustedMonthly = 24364;
const activities = [[monthly, "IBC-Br"], [21859, "Indústria"], [1455, "Comércio"], [23982, "Serviços"]];
const components = [["O que foi produzido", [[22083, "Agropecuária"], [22084, "Indústria"], [22089, "Serviços"]]],
  ["Como foi usado", [[22100, "Consumo das famílias"], [22101, "Consumo do governo"], [22102, "Investimentos"], [22103, "Exportações"], [22104, "Importações"]]]];
export const activityCodes = [gdp, adjustedGdp, adjustedMonthly, ...activities.map(([code]) => code), ...components.flatMap(([, list]) => list.map(([code]) => code))].sort((a, b) => a - b);

const month = date => date.slice(5, 7) + "/" + date.slice(0, 4);
export const quarterName = date => Math.ceil(Number(date.slice(5, 7)) / 3) + "º tri/" + date.slice(0, 4);
const back = (date, n) => monthDate(monthNumber(date) - n);
// Uma casa decimal, como o IBGE divulga.
export const one = v => signed(v, 1);
const activityPercent = v => finite(v) ? one(v) + "%" : "—";

// O IBC-Br define a edição: sai depois da indústria, do comércio e dos serviços do mesmo mês.
export function activityEditions(rows) {
  const last = rows.filter(r => r.code === adjustedMonthly && finite(r.original)).map(r => r.date).sort().at(-1);
  return last ? Array.from({ length: editionCount }, (_, i) => back(last, i)) : [];
}

// Variação, em %, da média de `count` períodos sobre a média dos mesmos períodos um ano antes. `step` é 1 no mês e 3 no trimestre.
export function accumulatedGrowth(series, date, count, step) {
  const sum = end => { let t = 0; for (let i = 0; i < count; i++) { const v = series?.get(back(end, i * step))?.original; if (!finite(v)) return null; t += v; } return t; };
  const now = sum(date), before = sum(back(date, 12));
  return finite(now) && before ? 100 * (now / before - 1) : null;
}

export function buildActivity(index, { retail, states }, edition) {
  const latest = (code, span) => [...(index.get(code)?.values() || [])].filter(r => finite(r.original) && back(r.date, -span) <= edition).map(r => r.date).sort().at(-1);
  const line = (code, date, step) => {
    const series = index.get(code), full = 12 / step, passed = Math.ceil(Number(date.slice(5, 7)) / step), at = (d, count) => accumulatedGrowth(series, d, count, step);
    return { code, date, annual: at(date, 1), year: at(date, passed), twelve: at(date, full), before: at(back(date, 12), full), previous: at(back(date, step), 1) };
  };
  // Sem o PIB na base, vale o último trimestre encerrado, e os números ficam vazios.
  const quarter = latest(gdp, 2) || latest(adjustedGdp, 2) || back(edition, Number(edition.slice(5, 7)) % 3 + 2), change = (code, metric, date) => index.get(code)?.get(date)?.[metric] ?? null;
  const quarters = Array.from({ length: 9 }, (_, i) => back(quarter, 3 * i)).map(date => ({ ...line(gdp, date, 3), name: quarterName(date), change: change(adjustedGdp, "qoq_pct", date) }));
  const indicators = activities.map(([code, name]) => { const date = latest(code, 0) || edition; return { ...line(code, date, 1), label: name, name: name + (date < edition ? " (até " + month(date) + ")" : "") }; });
  const months = Array.from({ length: 13 }, (_, i) => back(edition, i)).map(date => ({ date, name: month(date), change: change(adjustedMonthly, "mom_pct", date),
    ...Object.fromEntries(activities.map(([code]) => ["s" + code, accumulatedGrowth(index.get(code), date, 1, 1)])) }));
  const five = Array.from({ length: 5 }, (_, i) => back(quarter, 12 - 3 * i));
  const parts = components.map(([title, list]) => ({ title, rows: list.map(([code, name]) => ({ ...line(code, quarter, 3), name, quarters: five.map(d => accumulatedGrowth(index.get(code), d, 1, 3)) })) }));

  const dates = (count, step, last) => Array.from({ length: count }, (_, i) => back(last, step * (count - 1 - i)));
  const twelve = code => dates(121, 1, edition).map(date => ({ date, value: accumulatedGrowth(index.get(code), date, 12, 1) }));
  const charts = [
    { title: "PIB em quatro trimestres (%)", points: dates(41, 3, quarter).map(date => ({ date, value: accumulatedGrowth(index.get(gdp), date, 4, 3) })) },
    { title: "Nível do PIB (média de 1995 = 100)", points: dates(41, 3, quarter).map(date => ({ date, value: change(adjustedGdp, "original", date) })) },
    ...activities.map(([code, name]) => ({ title: name + " em 12 meses (%)", points: twelve(code) }))].map(c => ({ ...c, digits: 1 }));

  const sold = retail.dates.findLastIndex(d => d <= edition), shops = { date: retail.dates[sold], ...retailRows(retail, sold) };
  const year = states.years.filter(y => y < Number(edition.slice(0, 4))).at(-1), produced = { year, ...gdpRows(states, year) };

  const round = v => Number(v.toFixed(1)), moved = (v, up = "cresceu", down = "caiu") => round(v) === 0 ? "ficou estável" : `${v > 0 ? up : down} ${number(Math.abs(v), 1)}%`;
  const [now] = quarters, all = parts.flatMap(p => p.rows).filter(r => finite(r.annual)).sort((a, b) => b.annual - a.annual), best = all[0], worst = all.at(-1);
  const [index12, ...sectors] = indicators, rising = shops.states.filter(s => round(s.twelve) > 0).length, listed = sectors.filter(s => finite(s.twelve));
  const text = quarterName(now.date).replace(" tri/", " trimestre de ");
  const facts = [
    ...(finite(now.change) ? [`O PIB ${moved(now.change)} no ${text}, na comparação com o trimestre anterior.`] : []),
    ...(finite(now.twelve) ? [`Em quatro trimestres, o PIB ${moved(now.twelve)}${finite(now.before) ? `. Um ano antes, a variação era de ${activityPercent(now.before)}` : ""}.`] : []),
    ...(all.length > 1 ? [`Entre os componentes do PIB, a maior variação em um ano foi em ${best.name.toLowerCase()} (${activityPercent(best.annual)}), e a menor, em ${worst.name.toLowerCase()} (${activityPercent(worst.annual)}).`] : []),
    ...(finite(months[0].change) ? [`O IBC-Br, indicador mensal do Banco Central, ${moved(months[0].change, "subiu")} em ${monthName(edition)}${finite(index12.twelve) ? ` e tem variação de ${activityPercent(index12.twelve)} em 12 meses` : ""}.`] : []),
    ...(listed.length ? ["Variação em 12 meses: " + listed.map(s => `${s.name.toLowerCase()}, ${activityPercent(s.twelve)}`).join("; ") + "."] : []),
    `As vendas do comércio cresceram em ${rising} dos ${shops.states.length} estados em 12 meses. ${shops.states[0].name} teve a maior variação (${activityPercent(shops.states[0].twelve)}) e ${shops.states.at(-1).name}, a menor (${activityPercent(shops.states.at(-1).twelve)}).`,
  ];
  return { edition, title: monthName(edition), quarter: quarterName(quarter), quarters, indicators, months, five: five.map(quarterName), parts, shops, produced, charts, facts };
}

export const activityNotes = [
  "Os números medem o volume produzido ou vendido, sem o efeito dos preços.",
  "“Em um ano” compara com o mesmo mês ou trimestre do ano anterior. “12 meses” e “4 trimestres” comparam a média do período com a do período anterior de mesmo tamanho.",
  "A indústria e os serviços do mês vêm de pesquisas próprias e não são os mesmos do PIB. A pesquisa da indústria cobre extração e transformação, e no PIB entram também construção, energia e água. A de serviços deixa de fora comércio, bancos, saúde e governo, que no PIB contam como serviços.",
  "Comércio é o varejo, sem veículos, material de construção e atacado de alimentos.",
  "As comparações com o trimestre ou o mês anterior usam séries com ajuste sazonal, que descontam o que se repete todo ano, como o Natal.",
  "O IBC-Br é um indicador mensal do Banco Central e não substitui o PIB, que é trimestral e do IBGE. Investimentos são a formação bruta de capital fixo: máquinas, construção e outros bens de produção.",
  "O PIB sai cerca de dois meses depois do fim do trimestre, e o dos estados, cerca de dois anos depois do fim do ano. O boletim mostra o último disponível para o período da edição.",
  "As fontes revisam os dados, e as edições são refeitas a cada atualização.",
];

const cache = new WeakMap();
export function renderActivityBulletin({ main, data, el, select, state, metric, message, note, details, table }) {
  const list = activityEditions(data.rows);
  if (!list.length) return void main.append(message("O boletim de atividade aguarda uma coleta validada do Banco Central."));
  main.append(el("div", { class: "filters" }, select("bulletin-activity", "Edição", list.map(m => [m, month(m)]), list[0])));
  if (!cache.has(data.rows)) cache.set(data.rows, indexRows(data.rows));
  const bulletin = buildActivity(cache.get(data.rows), { retail: data.state_retail, states: data.state_gdp }, state["bulletin-activity"]), file = activityFile(bulletin.edition);
  const [now] = bulletin.quarters, section = (title, rows, columns, kind = "") => el("section", { class: "compare-table bulletin-group" + kind }, el("h4", {}, title), table(rows, columns));
  const card = r => metric(r.name + " em 12 meses", activityPercent(r.twelve), "Um ano antes: " + activityPercent(r.before));
  const parts = bulletin.parts.flatMap(p => p.rows), { shops, produced } = bulletin;
  main.append(el("h3", {}, "PIB e atividade · " + bulletin.title),
    el("div", { class: "kpis" }, metric("PIB em quatro trimestres", activityPercent(now.twelve), bulletin.quarter + " · Trimestre anterior: " + activityPercent(bulletin.quarters[1].twelve)), ...bulletin.indicators.slice(1).map(card)),
    el("div", { class: "actions" }, el("a", { class: "button", href: "./" + file, download: file.split("/")[1] }, "Baixar boletim · PDF"),
      el("a", { class: "text-link", href: shareHash("activity", {}) }, "Abrir crescimento e atividade")),
    note("Quatro páginas: PIB e atividade do mês, gráficos de dez anos, componentes do PIB e estados. Uma edição nova aparece quando sai o IBC-Br do mês."),
    el("ul", { class: "bulletin-facts" }, bulletin.facts.map(text => el("li", {}, text))),
    details("Ver todos os números",
      section("PIB por trimestre (%)", bulletin.quarters, [["name", "Trimestre"], ["change", "Tri. anterior", one], ["annual", "Em um ano", one], ["year", "No ano", one], ["twelve", "4 trimestres", one]]),
      section("Atividade no mês (%)", bulletin.indicators, [["name", "Indicador"], ["annual", "Em um ano", one], ["year", "No ano", one], ["twelve", "12 meses", one], ["before", "1 ano antes", one]]),
      section("Mês a mês, em um ano (%)", bulletin.months, [["name", "Mês"], ...activities.map(([code, name]) => ["s" + code, name, one])], " bulletin-months"),
      section("Componentes do PIB, " + bulletin.quarter + " (%)", parts, [["name", "Componente"], ["annual", "Em um ano", one], ["year", "No ano", one], ["twelve", "4 trimestres", one], ["before", "1 ano antes", one]]),
      section("Vendas do comércio nos estados, " + month(shops.date) + " (%)", [shops.brazil, ...shops.states], [["name", "Estado"], ["before", "Em um ano", one], ["year", "No ano", one], ["twelve", "12 meses", one]]),
      section("PIB dos estados em " + produced.year, produced.states, [["name", "Estado"], ["gdp", "R$ bilhões", v => number(v / 1000, 1)], ["share", "Parte (%)", v => number(v, 1)]])),
    details("Como ler estes números", [...activityNotes, "“1 ano antes” é a variação em 12 meses, ou em 4 trimestres, medida um ano antes."].map(text => note(text))));
}
