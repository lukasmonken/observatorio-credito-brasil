// Boletim de trabalho e renda. A página e o PDF usam os mesmos valores.
import { monthlyRates } from "./calculator.js";
import { editionCount, indexRows, monthName } from "./bulletin-data.js";
import { signed } from "./fiscal-bulletin.js";
import { balances } from "./jobs.js";
import { laborPeriod } from "./labor.js";
import { priceLevels, realWages, wageRaises } from "./minimum-wage.js";
import { finite, monthDate, monthNumber, number } from "./model.js";
import { shareHash } from "./share.js";

export const laborFile = date => "boletim/trabalho-" + date.slice(0, 7) + ".pdf";
const jobless = 24369, employed = 24379, searching = 24380, income = 24382;
export const inpc = 188;
export const laborCodes = [jobless, employed, searching, income];

const month = date => date.slice(5, 7) + "/" + date.slice(0, 4);
const back = (date, n) => monthDate(monthNumber(date) - n);
const quarterMonth = q => q.slice(0, 4) + "-" + String(3 * Number(q.slice(-1))).padStart(2, "0") + "-01";
export const quarterName = q => q.slice(-1) + "º tri/" + q.slice(0, 4);
const tenth = v => Number(v.toFixed(1));
const ratio = (now, old) => finite(now) && finite(old) && old ? 100 * (now / old - 1) : null;
const minus = (now, old) => finite(now) && finite(old) ? tenth(now - old) : null;
export const one = v => number(v, 1);
export const plus = v => signed(v, 1);
export const whole = v => number(v, 0);
export const jobsSaldo = v => signed(v, 0);
export const millions = v => finite(v) ? number(v / 1000, 1) : "—";
export const formats = {
  rate: { show: v => finite(v) ? one(v) + "%" : "—", change: minus, unit: " p.p." },
  people: { show: millions, change: ratio, unit: "%" },
  money: { show: v => finite(v) ? "R$\u00a0" + whole(v) : "—", change: ratio, unit: "%" },
};

// A desocupação define a edição. Cada mês é o último de um trimestre móvel.
export function laborEditions(rows) {
  const last = rows.filter(r => r.code === jobless && finite(r.original)).map(r => r.date).sort().at(-1);
  return last ? Array.from({ length: editionCount }, (_, i) => back(last, i)) : [];
}

// Estados no último trimestre do ano encerrado até a edição e presente nas três fontes.
export function laborStates({ regional, informality, wages }, edition) {
  const rates = new Map(regional.filter(r => r.level !== "N2").map(r => [r.name, r.rates])), key = q => q.replace("-", "0");
  const quarter = wages.dates.findLast(q => quarterMonth(q) <= edition && informality.quarters.includes(q) && finite(rates.get("Brasil")?.[key(q)]));
  if (!quarter) return null;
  const old = Number(quarter.slice(0, 4)) - 1 + quarter.slice(4), people = new Map(informality.series.places.filter(p => p.level !== "N2").map(p => [p.name, p]));
  const at = (list, dates, q) => list?.[dates.indexOf(q)] ?? null;
  const all = wages.places.map(({ code, name }) => {
    const pay = q => at(wages.series[code], wages.dates, q), informal = q => at(people.get(name)?.informality, informality.quarters, q), rate = q => rates.get(name)?.[key(q)] ?? null;
    return { name, jobless: rate(quarter), jobless_before: rate(old), informal: informal(quarter), informal_before: informal(old), income: pay(quarter), income_change: ratio(pay(quarter), pay(old)) };
  });
  const states = all.filter(r => r.name !== "Brasil").sort((a, b) => (b.jobless ?? -1) - (a.jobless ?? -1) || a.name.localeCompare(b.name, "pt-BR"));
  return { quarter, prices: wages.dates.at(-1), brazil: all.find(r => r.name === "Brasil"), states };
}

// Mesmas contas da página Salário mínimo: INPC até o fim do mês anterior ao do salário.
export function laborWage({ dates, series, code }, rates, edition) {
  const values = series[code], levels = priceLevels(rates), list = realWages(dates, values, levels, back(edition, 120), edition);
  const find = n => list.find(r => r.date === back(edition, n)), now = find(0);
  return { now: values[dates.indexOf(edition)] ?? null,
    raises: wageRaises(dates, values, levels).filter(r => r.date <= edition).slice(-5).reverse(),
    power: [12, 60, 120].map(n => { const old = find(n); return { name: month(back(edition, n)), wage: old?.wage ?? null, real: old?.real ?? null, gain: ratio(now?.real, old?.real) }; }) };
}

export function buildLabor(index, { jobs, informality, wages, minimum, regional }, edition) {
  const read = code => date => index.get(code)?.get(date)?.original ?? null, people = key => date => informality.series.rates[key][informality.dates.indexOf(date)] ?? null;
  const line = (name, kind, value) => {
    // Se a fonte atrasar, vale o último trimestre móvel do ano que passou, com a data no nome.
    const date = Array.from({ length: 12 }, (_, n) => back(edition, n)).find(d => finite(value(d))) ?? edition, values = [0, 3, 12].map(n => value(back(date, n)));
    const { show, change, unit } = formats[kind], moved = change(values[0], values[2]);
    return { name: name + (date < edition ? " (até " + month(date) + ")" : ""), kind, date, values, moved, value: show(values[0]), previous: show(values[1]), year: show(values[2]), change: finite(moved) ? plus(moved) + unit : "—" };
  };
  const survey = [line("Desocupação", "rate", read(jobless)), line("Subutilização", "rate", people("underuse")), line("Desalento", "rate", people("discouraged")), line("Informalidade", "rate", people("informality")),
    line("Pessoas ocupadas (milhões)", "people", read(employed)), line("Pessoas desocupadas (milhões)", "people", read(searching)), line("Rendimento médio real", "money", read(income))];
  const quarters = Array.from({ length: 5 }, (_, i) => back(edition, 3 * i)).map(date => ({ date, name: laborPeriod(date), jobless: read(jobless)(date), informal: people("informality")(date), employed: read(employed)(date), income: read(income)(date) }));

  const i = jobs.dates.findLastIndex(d => d <= edition), at = (code, j) => j < 0 ? {} : balances(jobs, code, j);
  const formal = at(jobs.total, i), old = at(jobs.total, i - 12), date = jobs.dates[i];
  const jobLines = [["Saldo no mês", "month"], ["Saldo no ano", "year"], ["Saldo em 12 meses", "twelve"], ["Total de empregos", "stock"]]
    .map(([name, key]) => ({ name, key, now: formal[key] ?? null, before: old[key] ?? null, show: key === "stock" ? whole : jobsSaldo }));
  const block = list => list.map(({ code, name }) => ({ name, ...at(code, i), before: at(code, i - 12).twelve ?? null }));
  const sectors = block(jobs.sectors).sort((a, b) => b.twelve - a.twelve), activities = block(jobs.activities).sort((a, b) => b.twelve - a.twelve), all = block([{ code: jobs.total, name: "Total" }])[0];
  const months = Array.from({ length: 13 }, (_, n) => i - n).filter(j => j > 0).map(j => ({ name: month(jobs.dates[j]), ...at(jobs.total, j), before: at(jobs.total, j - 12).month ?? null }));

  const lastIncome = [...(index.get(income)?.values() || [])].filter(r => finite(r.original)).map(r => r.date).sort().at(-1), prices = lastIncome ? month(back(lastIncome, 1)) : "—";
  const states = laborStates({ regional, informality, wages }, edition), wage = laborWage(minimum, monthlyRates(inpc, [...(index.get(inpc)?.values() || [])]), edition);

  const dates = Array.from({ length: 121 }, (_, n) => back(edition, 120 - n));
  const plot = (title, value, digits = 1) => { const points = dates.map(d => ({ date: d, value: value(d) })), first = points.findIndex(p => finite(p.value)), last = points.findLast(p => finite(p.value))?.date; return { title: title + (last < edition ? " até " + month(last) : ""), digits, points: points.slice(Math.max(first, 0)) }; };
  const scaled = (value, by) => finite(value) ? value / by : null, stock = (key, by) => d => { const j = jobs.dates.indexOf(d); return j < 0 ? null : scaled(at(jobs.total, j)[key], by); };
  const charts = [plot("Desocupação (%)", read(jobless)), plot("Pessoas ocupadas (milhões)", d => scaled(read(employed)(d), 1000)),
    plot("Rendimento médio real (R$)", read(income), 0), plot("Informalidade (% das pessoas ocupadas)", people("informality")),
    plot("Empregos com carteira (milhões)", stock("stock", 1e6)), plot("Saldo de vagas em 12 meses (mil)", stock("twelve", 1000), 0)];

  const [rate, , , informal, busy, idle, pay] = survey, until = r => r.date < edition ? " até " + monthName(r.date) : "";
  const moved = r => !finite(r.moved) ? "" : tenth(r.moved) === 0 ? ", sem variação em um ano" : `, ${r.moved > 0 ? "alta" : "queda"} de ${one(Math.abs(r.moved))}% em um ano`;
  const versus = r => [[r.values[1], r.previous, "três meses antes"], [r.values[2], r.year, "um ano antes"]].filter(([v]) => finite(v)).map(([, text, when]) => `${text} ${when}`).join(" e ");
  const ante = r => versus(r) && ", ante " + versus(r), counted = r => finite(r.values[0]);
  const saldo = v => (v > 0 ? "saldo positivo de " : v < 0 ? "saldo negativo de " : "saldo de ") + whole(Math.abs(v)) + " vagas";
  const known = (states?.states || []).filter(s => finite(s.jobless)), named = v => { const n = known.filter(s => s.jobless === v).map(s => s.name); return n.length > 1 ? n.slice(0, -1).join(", ") + " e " + n.at(-1) : n[0]; };
  const [high, low] = known.length ? [known[0].jobless, known.at(-1).jobless] : [];
  const facts = [
    `A desocupação foi de ${rate.value} da força de trabalho no trimestre encerrado em ${monthName(rate.date)}${ante(rate)}.`,
    ...(counted(busy) ? [`O país tinha ${busy.value} milhões de pessoas ocupadas${until(busy)}${moved(busy)}.${counted(idle) ? ` As desocupadas eram ${idle.value} milhões${until(idle)}${moved(idle)}.` : ""}`] : []),
    ...(counted(pay) ? [`O rendimento médio do trabalho principal foi de ${pay.value} por mês${until(pay)}, em reais de ${prices}${moved(pay)}, já descontada a inflação.`] : []),
    ...(counted(informal) ? [`A informalidade era de ${informal.value} das pessoas ocupadas${until(informal)}${ante(informal)}.`] : []),
    ...(finite(formal.month) ? [`O emprego com carteira teve ${saldo(formal.month)} em ${monthName(date)}.${finite(formal.twelve) ? ` Em 12 meses, teve ${saldo(formal.twelve)}${finite(old.twelve) ? `, ante ${saldo(old.twelve)} um ano antes` : ""}.` : ""}`] : []),
    ...(known.length > 1 ? [`No ${quarterName(states.quarter).replace(" tri/", " trimestre de ")}, a desocupação nos estados ia de ${formats.rate.show(low)} (${named(low)}) a ${formats.rate.show(high)} (${named(high)}).`] : []),
  ];
  return { edition, title: monthName(edition), period: laborPeriod(edition), prices, survey, quarters, formal: { date, month: month(date), lines: jobLines, all, sectors, activities, months }, states, wage, charts, facts };
}

export const laborNotes = b => [
  `Os números do IBGE são de trimestres móveis: três meses terminados no mês da edição, sem ajuste sazonal. Trimestres vizinhos têm dois meses em comum. Por isso, a comparação é com três meses antes, sem nenhum mês repetido, e com 12 meses antes.`,
  "Desocupação é a parte da força de trabalho, de 14 anos ou mais, que não tem trabalho e procura um. Subutilização soma essas pessoas, quem trabalha menos horas do que gostaria e quem poderia trabalhar, mas não procurou ou ainda não podia começar. Desalento é a taxa de pessoas que gostariam de trabalhar, mas desistiram de procurar.",
  "Informalidade é a parte das pessoas ocupadas que trabalha sem carteira, sem CNPJ ou ajudando a família sem salário. As taxas usam totais diferentes e não se somam.",
  `O rendimento médio do país é o do trabalho principal, por mês, antes dos descontos, em reais de ${b.prices}. A variação já desconta a inflação.${b.states ? ` O dos estados inclui todos os trabalhos e está em reais do ${quarterName(b.states.prices)}, com trimestres do ano encerrados em março, junho, setembro ou dezembro. Por isso, os dois valores do Brasil são diferentes.` : ""}`,
  "Os empregos com carteira vêm do Novo Caged, que começa em 2020 e cobre só o emprego formal. Não se somam aos números do IBGE nem se comparam com o Caged antigo. Saldo é o número de vagas abertas menos o de fechadas, sem ajuste sazonal. Os meses anteriores mudam com declarações entregues fora do prazo, e o saldo pode diferir do valor anunciado.",
  "O Novo Caged usado aqui não traz todas as atividades de serviços, e alguns empregos não têm setor identificado. Por isso, as somas ficam diferentes do total.",
  "Os dados do IBGE são estimativas por amostra. Diferenças pequenas entre períodos ou estados podem não ser reais. As fontes revisam os dados, e as edições são refeitas a cada atualização.",
];
export const wageNote = b => `O ganho real desconta a inflação do INPC. Os valores corrigidos estão em reais de ${month(b.edition)}, com os preços até o fim do mês anterior, como na página Salário mínimo.`;

const cache = new WeakMap();
export function renderLaborBulletin({ main, data, el, select, state, metric, message, note, details, table }) {
  const list = laborEditions(data.rows);
  if (!list.length) return void main.append(message("O boletim de trabalho aguarda uma coleta validada do Banco Central."));
  main.append(el("div", { class: "filters" }, select("bulletin-labor", "Edição", list.map(m => [m, month(m)]), list[0])));
  if (!cache.has(data.rows)) cache.set(data.rows, indexRows(data.rows));
  const bulletin = buildLabor(cache.get(data.rows), { jobs: data.jobs, informality: data.informality, wages: data.state_income, minimum: data.minimum_wage, regional: data.regional_labor || [] }, state["bulletin-labor"]), file = laborFile(bulletin.edition);
  const { survey, formal, states, wage } = bulletin, section = (title, rows, columns, kind = "") => el("section", { class: "compare-table bulletin-group" + kind }, el("h4", {}, title), table(rows, columns));
  const card = r => metric(r.name, r.value, "Três meses antes: " + r.previous + " · Um ano antes: " + r.year), twelve = formal.lines[2];
  const parts = [["name", "Setor"], ["month", "No mês", jobsSaldo], ["year", "No ano", jobsSaldo], ["twelve", "12 meses", jobsSaldo]];
  // O hífen invisível divide a palavra no celular.
  const rate = "Desocu\u00adpação (%)", informal = "Informa\u00adlidade (%)";
  main.append(el("h3", {}, "Trabalho e renda · " + bulletin.title),
    el("div", { class: "kpis" }, card(survey[0]), card(survey[6]), card(survey[3]), metric("Saldo de vagas com carteira em 12 meses", jobsSaldo(twelve.now), "Até " + formal.month + " · Um ano antes: " + jobsSaldo(twelve.before))),
    el("div", { class: "actions" }, el("a", { class: "button", href: "./" + file, download: file.split("/")[1] }, "Baixar boletim · PDF"),
      el("a", { class: "text-link", href: shareHash("labor", {}) }, "Abrir trabalho e renda")),
    note("Quatro páginas: principais números, gráficos de dez anos, emprego com carteira, estados e salário mínimo. Os números do IBGE são do trimestre móvel " + bulletin.period + ". Uma edição nova aparece quando sai a desocupação do mês."),
    el("ul", { class: "bulletin-facts" }, bulletin.facts.map(text => el("li", {}, text))),
    details("Ver todos os números",
      section("Trabalho e renda no país, " + bulletin.period, survey, [["name", "Indicador"], ["value", "Último"], ["previous", "3 meses antes"], ["year", "1 ano antes"]]),
      section("Emprego com carteira, " + formal.month, formal.lines.map(r => ({ name: r.name, now: r.show(r.now), before: r.show(r.before) })), [["name", "Vagas"], ["now", "Último"], ["before", "1 ano antes"]]),
      section("Trimestres móveis sem meses repetidos", bulletin.quarters, [["name", "Trimestre"], ["jobless", rate, one], ["informal", informal, one], ["employed", "Ocupa\u00addas (mi)", millions], ["income", "Rendi\u00admento (R$)", whole]]),
      section("Saldo de vagas por setor, " + formal.month, formal.sectors, parts),
      section("Saldo de vagas nos serviços, " + formal.month, formal.activities, [["name", "Atividade"], ...parts.slice(1)]),
      section("Saldo de vagas mês a mês", formal.months, [["name", "Mês"], ["month", "No mês", jobsSaldo], ["before", "1 ano antes", jobsSaldo], ["twelve", "12 meses", jobsSaldo]], " bulletin-months"),
      ...(states ? [section("Estados, " + quarterName(states.quarter) + " · renda de todos os trabalhos", [states.brazil, ...states.states], [["name", "Estado"], ["jobless", rate, one], ["informal", informal, one], ["income", "Renda (R$)", whole], ["income_change", "Renda em 1 ano (%)", plus]])] : []),
      section("Reajustes do salário mínimo", wage.raises.map(r => ({ ...r, name: month(r.date) })), [["name", "Mês"], ["wage", "Valor (R$)", whole], ["raise", "Aumento (%)", plus], ["inflation", "Inflação (%)", one], ["real", "Ganho real (%)", plus]]),
      section("Poder de compra do salário mínimo até " + month(bulletin.edition), wage.power, [["name", "Desde"], ["wage", "Valor da época (R$)", whole], ["real", "Corrigido (R$)", whole], ["gain", "Ganho real (%)", plus]])),
    details("Como ler estes números", [...laborNotes(bulletin), wageNote(bulletin)].map(text => note(text))));
}
