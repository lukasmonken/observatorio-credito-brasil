// Boletim de juros e crédito. A página e o PDF usam os mesmos valores.
import { editionCount, indexRows, monthName } from "./bulletin-data.js";
import { accountingChange } from "./credit-context.js";
import { placeHistory } from "./credit-states.js";
import { signed } from "./fiscal-bulletin.js";
import { finite, monthDate, monthNumber, number } from "./model.js";
import { reading, stocks, yearInflation } from "./sector-credit.js";
import { shareHash } from "./share.js";

export const creditFile = date => "boletim/credito-" + date.slice(0, 7) + ".pdf";
const total = 20539, families = "famílias", firms = "empresas";
const rates = [
  ["Juros (% ao ano)", [[432, "Meta Selic, no fim do mês"], [20714, "Novos empréstimos, média"], [20716, "Novos empréstimos, famílias"], [20715, "Novos empréstimos, empresas"],
    [20740, "Famílias, só recursos livres"], [25351, "Contratos em aberto (ICC)"]]],
  ["Spread (pontos percentuais)", [[20783, "Média"], [20785, "Famílias"], [20784, "Empresas"]]],
  ["Inadimplência (% da dívida)", [[21082, "Total"], [21084, "Famílias"], [21083, "Empresas"]]],
  ["Dívida, renda e PIB (%)", [[29037, "Endividamento das famílias"], [29034, "Renda das famílias comprometida"], [20622, "Crédito em relação ao PIB"]]]];
const balances = [[total, "Total"], [20541, "Famílias"], [20540, "Empresas"]];
// Volume do mês e a mesma série com ajuste sazonal.
const grants = [[20631, 24439, "Total"], [20633, 24441, "Famílias"], [20632, 24440, "Empresas"]];
const directed = [[20612, "Financiamento imobiliário"], [20609, "Crédito rural"]];
export const creditCodes = [...rates.flatMap(([, list]) => list.map(([code]) => code)), ...balances.map(([code]) => code), ...grants.flatMap(([a, b]) => [a, b]), ...directed.map(([code]) => code)].sort((a, b) => a - b);

export const month = date => date.slice(5, 7) + "/" + date.slice(0, 4);
const back = (date, n) => monthDate(monthNumber(date) - n), minus = (a, b) => finite(a) && finite(b) ? a - b : null;
export const one = v => signed(v, 1), points = v => signed(v, 2), two = v => finite(v) ? number(v) : "—";
export const billions = v => finite(v) ? number(v / 1000, 1) : "—";
const percent = v => finite(v) ? number(v) + "%" : "—";
const crosses = date => date >= accountingChange.date && back(date, 12) < accountingChange.date;

export function creditEditions(rows) {
  const last = rows.filter(r => r.code === total && finite(r.original)).map(r => r.date).sort().at(-1);
  return last ? Array.from({ length: editionCount }, (_, i) => back(last, i)) : [];
}

// Variação, em %, da soma de 12 meses sobre a dos 12 anteriores. `real` soma cada mês já corrigido pelo IPCA.
export function yearGrowth(series, date, metric) {
  const sum = end => { let t = 0; for (let i = 0; i < 12; i++) { const v = series?.get(back(end, i))?.[metric]; if (!finite(v)) return null; t += v; } return t; };
  const now = sum(date), before = sum(back(date, 12));
  return finite(now) && before ? 100 * (now / before - 1) : null;
}

export function buildCredit(index, { detail, states, sectors }, edition) {
  const read = (code, date, metric = "original") => index.get(code)?.get(date)?.[metric] ?? null;
  const latest = code => [...(index.get(code)?.values() || [])].filter(r => finite(r.original) && r.date <= edition).map(r => r.date).sort().at(-1);
  const named = (code, name) => { const date = latest(code); return { code, date, name: name + (date < edition ? " (até " + month(date) + ")" : "") }; };
  const level = ([code, name]) => {
    const row = named(code, name), at = n => row.date ? read(code, back(row.date, n)) : null, [now, previous, before] = [at(0), at(1), at(12)];
    return { ...row, now, previous, before, monthly: minus(now, previous), annual: minus(now, before) };
  };
  const stock = ([code, name]) => { const row = named(code, name), at = metric => row.date ? read(code, row.date, metric) : null;
    return { ...row, balance: at("original"), monthly: at("mom_pct"), annual: at("yoy_pct"), real: at("real_yoy_pct") }; };
  const indicators = rates.map(([title, list]) => ({ title, rows: list.map(level) })), row = code => indicators.flatMap(g => g.rows).find(r => r.code === code);
  const loans = grants.map(([code, adjusted, name]) => { const r = named(code, name), series = index.get(code);
    return { ...r, value: r.date ? read(code, r.date) : null, monthly: r.date ? read(adjusted, r.date, "mom_pct") : null, twelve: r.date ? read(code, r.date, "sum12") : null,
      annual: r.date ? yearGrowth(series, r.date, "original") : null, real: r.date ? yearGrowth(series, r.date, "real") : null }; });
  const saldo = balances.map(stock);
  const months = Array.from({ length: 13 }, (_, i) => back(edition, i)).map(date => ({ date, name: month(date), growth: read(total, date, "yoy_pct"),
    ...Object.fromEntries([432, 20716, 20715, 21084, 21083].map(code => ["s" + code, read(code, date)])) }));

  // As bases extras trazem todos os meses completos. Vale o último até a edição.
  const position = base => base.dates.findLastIndex(d => d <= edition);
  const ipca = new Map([...(index.get(433)?.values() || [])].map(r => [r.date, r.original])), i = position(detail), date = detail.dates[i];
  const free = code => { const { stock, growth } = reading(detail.series[code], detail.series[code], i, null); return { balance: stock, growth }; };
  const modalities = [["PF", families], ["PJ", firms]].map(([segment, owner]) => ({ segment, owner, ...free(detail.totals[segment]),
    rows: detail.modalities.filter(m => m.segment === segment).map(m => {
      const at = (key, n) => detail.series[m[key]][i - n] ?? null;
      return { name: m.name, owner, full: `${m.name} (${owner})`, ...free(m.balance), rate: at("rate", 0), before: at("rate", 12), change: minus(at("rate", 0), at("rate", 12)),
        arrears: at("default", 0), arrearsChange: minus(at("default", 0), at("default", 12)) };
    }).sort((a, b) => b.balance - a.balance) }));
  const round = (v, digits = 2) => Number(v.toFixed(digits)), all = modalities.flatMap(m => m.rows).filter(r => finite(r.change)).sort((a, b) => b.change - a.change);
  const movers = { up: all.filter(r => round(r.change) > 0), down: all.filter(r => round(r.change) < 0).reverse() };

  const j = position(states), place = (id, name) => ({ id, name, ...placeHistory(states, id, "Total")[j] });
  const places = { date: states.dates[j], brazil: place("BR", "Brasil"),
    states: states.places.filter(p => p.region).map(p => place(p.id, p.name)).sort((a, b) => b.default - a.default || a.name.localeCompare(b.name, "pt-BR")) };
  const k = position(sectors), values = stocks(sectors), inflation = yearInflation(ipca, sectors.dates[k]), sector = (key, name) => ({ name, ...reading(values.get(key), values.get("total"), k, inflation) });
  const largest = (a, b) => (a.name === "Outros") - (b.name === "Outros") || b.stock - a.stock;
  const business = { date: sectors.dates[k], total: sector("total", "Total"), sectors: sectors.sectors.map(s => sector(s.key, s.name)).sort(largest),
    activities: sectors.sectors.flatMap(s => s.activities.map(a => sector(String(a.code), s.name.replace("Demais serviços", "Serviços") + ": " + a.name[0].toLowerCase() + a.name.slice(1)))).sort(largest).slice(0, 10) };

  const dates = Array.from({ length: 121 }, (_, n) => back(edition, 120 - n)), line = (code, metric) => dates.map(d => ({ date: d, value: read(code, d, metric) }));
  const both = (a, b) => [{ name: "Famílias", points: line(a) }, { name: "Empresas", points: line(b) }];
  const charts = [
    { title: "Meta Selic (% ao ano)", points: line(432) },
    { title: "Juros dos novos empréstimos (% ao ano)", lines: both(20716, 20715) },
    { title: "Saldo de crédito, variação em 12 meses (%)", digits: 1, lines: [{ name: "Sem descontar a inflação", points: line(total, "yoy_pct") }, { name: "Descontada a inflação", points: line(total, "real_yoy_pct") }] },
    { title: "Inadimplência (% da dívida)", lines: both(21084, 21083), marker: accountingChange },
    { title: "Endividamento das famílias (% da renda de 12 meses)", points: line(29037) },
    { title: "Renda das famílias comprometida com dívidas (%)", points: line(29034) }];

  const amount = v => number(Math.abs(v)) + (round(Math.abs(v)) < 2 ? " ponto percentual" : " pontos percentuais");
  const beside = (v, when) => round(v) === 0 ? "no mesmo nível " + when : `${amount(v)} ${v > 0 ? "acima" : "abaixo"} ${when}`;
  const moved = v => round(v, 1) === 0 ? "sem variação" : `${v > 0 ? "alta" : "queda"} de ${number(Math.abs(v), 1)}%`;
  const [mean, home, firm, selic, late, lateFirm, debt, burden] = [20714, 20716, 20715, 432, 21084, 21083, 29037, 29034].map(row), [credit] = saldo, { up, down } = movers;
  const gaps = [[mean.monthly, "do mês anterior"], [mean.annual, "de um ano antes"]].filter(([v]) => finite(v)).map(([v, when]) => beside(v, when));
  const spoken = r => r.full[0].toLowerCase() + r.full.slice(1);
  const inMonth = r => r.date < edition ? " em " + monthName(r.date) : "";
  const facts = [
    finite(mean.now) && `Os juros médios dos novos empréstimos foram de ${percent(mean.now)} ao ano em ${monthName(mean.date)}${gaps.length ? ", " + gaps.join(" e ") : ""}.`,
    finite(home.now) && finite(firm.now) && `A média foi de ${percent(home.now)} ao ano para as famílias${inMonth(home)} e de ${percent(firm.now)} para as empresas${inMonth(firm)}.${finite(selic.now) ? ` A meta Selic estava em ${percent(selic.now)} no fim de ${monthName(selic.date)}.` : ""}`,
    finite(credit.balance) && `O saldo de crédito era de R$ ${number(credit.balance / 1e6)} trilhões${finite(credit.annual) ? `, ${moved(credit.annual)} em 12 meses` : ""}${finite(credit.real) ? ` (${one(credit.real)}% descontada a inflação)` : ""}.`,
    finite(late.now) && finite(lateFirm.now) && `A inadimplência, parte da dívida com atraso acima de 90 dias, era de ${percent(late.now)} nas famílias${inMonth(late)} e de ${percent(lateFirm.now)} nas empresas${inMonth(lateFirm)}.${finite(late.before) && finite(lateFirm.before) ? ` Um ano antes, era de ${percent(late.before)} e ${percent(lateFirm.before)}${crosses(late.date) ? ", antes da mudança contábil de janeiro de 2025" : ""}.` : ""}`,
    finite(debt.now) && finite(burden.now) && `Em ${monthName(debt.date)}, as dívidas das famílias com o sistema financeiro equivaliam a ${percent(debt.now)} da renda de 12 meses. O pagamento das dívidas tomava ${percent(burden.now)} da renda mensal${burden.date === debt.date ? "" : " em " + monthName(burden.date)}.`,
    all.length > 0 && `Em um ano${date < edition ? " até " + monthName(date) : ""}, os juros ${up.length ? `subiram em ${up.length}` : "não subiram em nenhuma"} das ${all.length} modalidades com recursos livres.${up.length ? ` A maior alta foi em ${spoken(up[0])}, de ${amount(up[0].change)}.` : ""}${down.length ? ` A maior queda foi em ${spoken(down[0])}, de ${amount(down[0].change)}.` : ""}`,
  ].filter(Boolean);
  return { edition, title: monthName(edition), indicators, balances: saldo, loans, months, date, modalities, directed: directed.map(stock), movers, places, business, charts, facts,
    ipca: { date: latest(433), value: latest(433) ? read(433, latest(433), "inflation12") : null }, crossing: { detail: crosses(date), states: crosses(places.date) } };
}

export const creditNotes = [
  "Juros, spread e inadimplência são médias de todo o crédito, com recursos livres e direcionados, salvo quando o texto diz “recursos livres”. No crédito direcionado, como o imobiliário e o rural, há regras de uso do dinheiro ou das taxas.",
  "Os juros são a média do que foi contratado no mês, ponderada pelo valor. Não são uma oferta. O ICC é o custo médio de todos os contratos em aberto, também os antigos. A Selic é a meta que valia no último dia do mês.",
  "Spread é a diferença entre os juros cobrados e o custo do dinheiro para os bancos. Inadimplência é a parte da dívida com atraso acima de 90 dias.",
  "Diferenças entre taxas estão em pontos percentuais (p.p.): de 20% para 21% há alta de 1 ponto percentual.",
  "A regra contábil dos atrasos mudou em janeiro de 2025. Comparar a inadimplência antes e depois exige cautela.",
  "Endividamento é a dívida das famílias com o sistema financeiro sobre a renda de 12 meses. A renda comprometida é a parte da renda mensal usada para pagar as dívidas, em média de três meses com ajuste sazonal. Os dois saem um mês depois dos outros dados.",
  "Saldo é o que falta pagar no fim do mês. “Descontada a inflação” usa o IPCA. Onde isso não está escrito, a variação é nominal, em valores da época.",
  "Os totais por estado e por setor vêm de outras séries do Banco Central e podem diferir um pouco do saldo de crédito geral.",
  "As fontes revisam os dados, e as edições são refeitas a cada atualização.",
];

const cache = new WeakMap();
export function renderCreditBulletin({ main, data, el, select, state, metric, message, note, details, table }) {
  const list = creditEditions(data.rows);
  if (!list.length) return void main.append(message("O boletim de juros e crédito aguarda uma coleta validada do Banco Central."));
  main.append(el("div", { class: "filters" }, select("bulletin-credit", "Edição", list.map(m => [m, month(m)]), list[0])));
  if (!cache.has(data.rows)) cache.set(data.rows, indexRows(data.rows));
  const bulletin = buildCredit(cache.get(data.rows), { detail: data.credit_detail, states: data.credit_states, sectors: data.sector_credit }, state["bulletin-credit"]), file = creditFile(bulletin.edition);
  const section = (title, rows, columns, kind = "") => el("section", { class: "compare-table bulletin-group bulletin-credit" + kind }, el("h4", {}, title), table(rows, columns));
  const row = code => bulletin.indicators.flatMap(g => g.rows).find(r => r.code === code), [credit] = bulletin.balances, { places, business } = bulletin;
  const card = (label, r) => metric(label, percent(r.now), (r.date < bulletin.edition ? month(r.date) + " · " : "") + "Um ano antes: " + percent(r.before));
  const variation = [["name", "Item"], ["balance", "R$ bi", billions], ["monthly", "No mês (%)", one], ["annual", "12 meses (%)", one], ["real", "Sem inflação (%)", one]];
  const firmColumns = [["stock", "R$ bi", billions], ["growth", "12 meses (%)", one], ["real", "Sem inflação (%)", one]];
  main.append(el("h3", {}, "Juros e crédito · " + bulletin.title),
    el("div", { class: "kpis" }, card("Juros médios ao ano", row(20714)),
      metric("Saldo de crédito", finite(credit.balance) ? "R$ " + number(credit.balance / 1e6) + " tri" : "—", (finite(credit.annual) ? one(credit.annual) + "%" : "—") + " em 12 meses"),
      card("Inadimplência das famílias", row(21084)), card("Endividamento das famílias", row(29037))),
    el("div", { class: "actions" }, el("a", { class: "button", href: "./" + file, download: file.split("/")[1] }, "Baixar boletim · PDF"),
      el("a", { class: "text-link", href: shareHash("credit", {}) }, "Abrir juros e crédito")),
    note("Quatro páginas: juros, saldos e novas operações, gráficos de dez anos, modalidades, e crédito por estado e por atividade. Uma edição nova aparece quando sai o saldo de crédito do mês."),
    el("ul", { class: "bulletin-facts" }, bulletin.facts.map(text => el("li", {}, text))),
    details("Ver todos os números",
      bulletin.indicators.map(g => section(g.title, g.rows, [["name", "Indicador"], ["now", "Último", two], ["previous", "Mês antes", two], ["before", "1 ano antes", two], ["annual", "Em 1 ano (p.p.)", points]])),
      section("Saldo de crédito", [...bulletin.balances, ...bulletin.directed.map(r => ({ ...r, name: "Famílias: " + r.name[0].toLowerCase() + r.name.slice(1) }))], variation),
      section("Novas operações de crédito no mês", bulletin.loans, [["name", "Item"], ["value", "R$ bi", billions], ["monthly", "Mês anterior* (%)", one]]),
      section("Novas operações de crédito em 12 meses", bulletin.loans, [["name", "Item"], ["twelve", "R$ bi", billions], ["annual", "Em 1 ano (%)", one], ["real", "Sem inflação (%)", one]]),
      note("* Com ajuste sazonal, que desconta o que se repete todo ano. “Sem inflação” é a variação descontada a inflação."),
      section("Mês a mês (%)", bulletin.months, [["name", "Mês"], ["s432", "Selic", two], ["s20716", "Juros, famílias", two], ["s20715", "Juros, empresas", two], ["growth", "Saldo, 12 meses", one]], " bulletin-months"),
      bulletin.modalities.flatMap(m => [
        section(`Juros por modalidade, ${m.owner}, recursos livres, ${month(bulletin.date)}`, m.rows, [["name", "Modalidade"], ["rate", "% ao ano", two], ["before", "1 ano antes", two], ["change", "Em 1 ano (p.p.)", points]]),
        section(`Saldo e atrasos por modalidade, ${m.owner}, recursos livres, ${month(bulletin.date)}`, m.rows, [["name", "Modalidade"], ["balance", "R$ bi", billions], ["growth", "12 meses (%)", one], ["arrears", "Atrasos (%)", two], ["arrearsChange", "Em 1 ano (p.p.)", points]])]),
      section("Crédito por estado, " + month(places.date), [places.brazil, ...places.states], [["name", "Estado"], ["balance", "R$ bi", v => number(v, 1)], ["growth", "12 meses (%)", one], ["default", "Atrasos (%)", two], ["change", "Em 1 ano (p.p.)", points]]),
      section("Crédito a empresas e governos por setor, " + month(business.date), [business.total, ...business.sectors], [["name", "Setor"], ...firmColumns]),
      section("Atividades com maior saldo, " + month(business.date), business.activities, [["name", "Atividade"], ...firmColumns])),
    details("Como ler estes números", creditNotes.map(text => note(text))));
}
