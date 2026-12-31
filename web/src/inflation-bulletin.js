// Boletim de inflação. A página e o PDF usam os mesmos valores.
import { editionCount, indexRows, monthName, show } from "./bulletin-data.js";
import { inflationTarget } from "./credit-context.js";
import { signed } from "./fiscal-bulletin.js";
import { loadInflation } from "./inflation-detail.js";
import { finite, monthDate, monthNumber, number } from "./model.js";
import { cleanName, commonWeight, movers } from "./price-movers.js";
import { shareHash } from "./share.js";

export const inflationFile = date => "boletim/inflacao-" + date.slice(0, 7) + ".pdf";
const indexes = [[433, "IPCA"], [188, "INPC"], [7478, "IPCA-15"], [189, "IGP-M"], [7456, "INCC-M"]];
// O número do grupo no IBGE e a série do Banco Central com o histórico antes dele.
const drawn = [["1", 1635], ["2", 1636], ["5", 1639], ["6", 1641]];
const month = date => date.slice(5, 7) + "/" + date.slice(0, 4);
const pct = v => show(v, "%");
const topItems = 8;
// No meio da frase, o nome do item começa com minúscula. Siglas ficam como estão.
const spoken = name => /^\p{Lu}\p{Ll}/u.test(name) ? name[0].toLowerCase() + name.slice(1) : name;

const country = dataset => dataset.rows.filter(r => r[1] === "1");
const levelOf = (dataset, row) => dataset.categories[row[2]].level;
// Os 12 últimos meses presentes no Banco Central e no detalhe do IBGE. A base do detalhe tem 36 meses.
export const inflationEditions = (rows, dataset) => {
  const known = new Set(rows.filter(r => r.code === 433 && finite(r.original)).map(r => r.date));
  return country(dataset).filter(r => levelOf(dataset, r) === 0 && finite(r[3]) && known.has(r[0])).map(r => r[0]).sort().reverse().slice(0, editionCount);
};

export function buildInflation(index, dataset, edition) {
  const back = n => monthDate(monthNumber(edition) - n), read = (code, date, metric) => index.get(code)?.get(date)?.[metric] ?? null;
  const current = country(dataset).filter(r => r[0] === edition);
  // A contribuição é o peso do mês vezes a variação do mês, em pontos percentuais.
  const line = r => ({ id: r[2], full: dataset.categories[r[2]].name, name: cleanName(dataset.categories[r[2]].name), month: r[3], year: r[4], twelve: r[5], weight: r[6], points: finite(r[3]) && finite(r[6]) ? r[3] * r[6] / 100 : null });
  const at = level => current.filter(r => levelOf(dataset, r) === level).map(line);
  const general = at(0)[0], subgroups = at(2);
  const groups = at(1).map(g => ({ ...g, digit: g.full[0], parts: subgroups.filter(s => s.full[0] === g.full[0]) }))
    // Grupo com um subgrupo só repetiria a mesma linha.
    .map(g => ({ ...g, parts: g.parts.length > 1 ? g.parts : [] })).sort((a, b) => b.points - a.points);

  const prices = indexes.map(([code, name]) => ({ code, name, month: read(code, edition, "original"), year: read(code, edition, "inflation_ytd"),
    twelve: read(code, edition, "inflation12"), before: read(code, back(12), "inflation12") }));
  const months = Array.from({ length: 13 }, (_, n) => ({ date: back(n), name: month(back(n)), ipca: read(433, back(n), "original"), twelve: read(433, back(n), "inflation12"),
    inpc: read(188, back(n), "original"), igpm: read(189, back(n), "original") }));
  const regions = dataset.rows.filter(r => r[0] === edition && r[1] !== "1" && levelOf(dataset, r) === 0)
    .map(r => ({ name: dataset.locations[r[1]].name, month: r[3], year: r[4], twelve: r[5] })).sort((a, b) => b.twelve - a.twelve || a.name.localeCompare(b.name, "pt-BR"));

  // Altas e quedas olham só os itens mais consumidos. No que mais pesou, o próprio peso já escolhe.
  const ends = metric => { const list = movers(dataset, edition, "all", metric, true);
    return { up: list.filter(r => r.change > 0).slice(0, topItems), down: list.filter(r => r.change < 0).reverse().slice(0, topItems) }; };
  const items = at(4).filter(r => finite(r.month)), weighed = items.filter(r => finite(r.points)).sort((a, b) => b.points - a.points);
  const products = { monthly: ends("monthly"), annual: ends("annual"),
    points: { up: weighed.filter(r => r.points > 0).slice(0, topItems), down: weighed.filter(r => r.points < 0).reverse().slice(0, topItems) } };
  const rising = 100 * items.filter(r => r.month > 0).length / items.length;

  // O IBGE publica o acumulado dos grupos só nos meses da base. Antes, vale a composição das taxas mensais.
  const official = new Map(country(dataset).filter(r => levelOf(dataset, r) === 1).map(r => [dataset.categories[r[2]].name[0] + r[0], r[5]]));
  const dates = Array.from({ length: 121 }, (_, n) => back(120 - n));
  const line12 = (code, digit) => dates.map(date => ({ date, value: official.get(digit + date) ?? read(code, date, "inflation12") }));
  const charts = [{ title: "IPCA em 12 meses (%)", points: line12(433), target: inflationTarget }, { title: "IGP-M em 12 meses (%)", points: line12(189) },
    ...drawn.map(([digit, code]) => ({ title: groups.find(g => g.digit === digit).name + " em 12 meses (%)", points: line12(code, digit) }))];

  const moved = v => Math.abs(v) < 0.005 ? "ficou estável" : `${v > 0 ? "subiu" : "caiu"} ${number(Math.abs(v))}%`;
  const place = v => v > inflationTarget.high ? `acima do limite de ${number(inflationTarget.high, 1)}% da meta` : v < inflationTarget.low ? `abaixo do piso de ${number(inflationTarget.low, 1)}% da meta` : `dentro do intervalo da meta, de ${number(inflationTarget.low, 1)}% a ${number(inflationTarget.high, 1)}%`;
  const [ipca, inpc, , igpm] = prices, first = groups[0], { up, down } = products.monthly;
  const facts = [
    `O IPCA ${moved(ipca.month)} em ${monthName(edition)}${finite(months[1].ipca) ? `. No mês anterior, a variação foi de ${pct(months[1].ipca)}` : ""}.`,
    ...(finite(ipca.twelve) ? [`Em 12 meses, a inflação foi de ${pct(ipca.twelve)}, ${place(Number(ipca.twelve.toFixed(2)))}.`] : []),
    first.points > 0 ? `O grupo que mais puxou o índice para cima foi ${first.name}, com ${number(first.points)} ponto percentual.` : "Nenhum grupo puxou o índice para cima no mês.",
    `De cada 100 itens pesquisados, ${number(rising, 0)} ficaram mais caros no mês.`,
    ...(up.length && down.length ? [`Entre os itens mais consumidos, a maior alta do mês foi de ${spoken(up[0].name)} (${signed(up[0].change, 2)}%) e a maior queda, de ${spoken(down[0].name)} (${signed(down[0].change, 2)}%).`] : []),
    ...(finite(inpc.twelve) && finite(igpm.twelve) ? [`Em 12 meses, o INPC acumulou ${pct(inpc.twelve)} e o IGP-M, ${pct(igpm.twelve)}.`] : []),
  ];
  return { edition, title: monthName(edition), general, prices, months, groups, regions, products, rising, itemCount: items.length, charts, facts };
}

export const inflationNotes = [
  "IPCA é a inflação oficial. INPC mede a cesta de famílias com renda de 1 a 5 salários mínimos. IPCA-15 é a prévia do IPCA. IGP-M, da FGV, inclui preços no atacado e na construção. INCC-M mede o custo da construção.",
  "Contribuição é quanto cada grupo ou item somou ao IPCA do mês, em pontos percentuais: o peso na cesta vezes a variação do mês.",
  "Altas e quedas consideram os itens com peso de pelo menos " + number(commonWeight) + "% na cesta. Os outros são pouco comprados e costumam variar muito.",
  "As regiões são as áreas pesquisadas pelo IBGE. Cada uma tem a própria cesta e não representa o estado inteiro.",
  "A meta de inflação é de 3% ao ano, com intervalo de 1,5% a 4,5%. Desde janeiro de 2025, ela vale para o acumulado em 12 meses, mês a mês.",
];

const ready = new Map(), cache = new WeakMap();
export function renderInflationBulletin(ui) {
  const { main, data, el, message, note, render } = ui, file = data.inflation_files?.["7060"];
  if (!file) return void main.append(message("O boletim de inflação aguarda uma coleta validada do IBGE."));
  if (ready.has(file.file)) return page(ui, ready.get(file.file));
  const loading = note("Carregando os preços do IBGE…");
  main.append(loading);
  loadInflation(file).then(dataset => { ready.set(file.file, dataset); if (loading.isConnected) render(); })
    .catch(() => { if (loading.isConnected) loading.replaceWith(message("Não foi possível carregar o boletim de inflação. Confira a conexão.", "error"), el("button", { type: "button", onclick: render }, "Tentar novamente")); });
}

function page({ main, data, el, select, state, metric, message, note, details, table }, dataset) {
  const editionsList = inflationEditions(data.rows, dataset);
  if (!editionsList.length) return void main.append(message("O boletim de inflação aguarda uma coleta validada do IBGE."));
  main.append(el("div", { class: "filters" }, select("bulletin-inflation", "Edição", editionsList.map(m => [m, month(m)]), editionsList[0])));
  if (!cache.has(data.rows)) cache.set(data.rows, indexRows(data.rows));
  const bulletin = buildInflation(cache.get(data.rows), dataset, state["bulletin-inflation"]), file = inflationFile(bulletin.edition);
  const two = v => finite(v) ? number(v) : "—", [ipca, inpc, , igpm] = bulletin.prices;
  const section = (title, rows, columns, kind = "") => el("section", { class: "compare-table bulletin-group" + kind }, el("h4", {}, title), table(rows, columns));
  const grouped = bulletin.groups.flatMap(g => [g, ...g.parts.map(p => ({ ...p, name: "– " + p.name }))]);
  const changes = [["name", "Item"], ["change", "Variação (%)", v => signed(v, 2)]], points = [["name", "Item"], ["points", "Pontos percentuais", v => signed(v, 2)]];
  const { monthly, annual, points: weighed } = bulletin.products;
  const card = (row, label) => metric(label, pct(row.twelve), "No mês: " + pct(row.month) + " · Um ano antes: " + pct(row.before));
  main.append(el("h3", {}, "Inflação · " + bulletin.title),
    el("div", { class: "kpis" }, metric("IPCA no mês", pct(ipca.month), "Mês anterior: " + pct(bulletin.months[1].ipca)), card(ipca, "IPCA em 12 meses"), card(inpc, "INPC em 12 meses"), card(igpm, "IGP-M em 12 meses")),
    el("div", { class: "actions" }, el("a", { class: "button", href: "./" + file, download: file.split("/")[1] }, "Baixar boletim · PDF"),
      el("a", { class: "text-link", href: shareHash("inflation", { "inflation-view": "movers" }) }, "Ver o que mais subiu")),
    note("Quatro páginas: principais índices, gráficos de dez anos e regiões, produtos e grupos do IPCA. Uma edição nova aparece quando sai o IPCA do mês."),
    el("ul", { class: "bulletin-facts" }, bulletin.facts.map(text => el("li", {}, text))),
    details("Ver todos os números",
      section("Índices de preços (%)", bulletin.prices, [["name", "Índice"], ["month", "No mês", two], ["year", "No ano", two], ["twelve", "12 meses", two], ["before", "1 ano antes", two]]),
      section("Mês a mês (%)", bulletin.months, [["name", "Mês"], ["ipca", "IPCA", two], ["twelve", "IPCA 12 meses", two], ["inpc", "INPC", two], ["igpm", "IGP-M", two]], " bulletin-months"),
      section("Regiões, IPCA (%)", bulletin.regions, [["name", "Região"], ["month", "No mês", two], ["year", "No ano", two], ["twelve", "12 meses", two]]),
      section("Maiores altas no mês", monthly.up, changes), section("Maiores quedas no mês", monthly.down, changes),
      section("Maiores altas em 12 meses", annual.up, changes), section("Maiores quedas em 12 meses", annual.down, changes),
      section("O que mais puxou o IPCA para cima no mês", weighed.up, points), section("O que mais puxou o IPCA para baixo no mês", weighed.down, points),
      section("Grupos do IPCA", grouped, [["name", "Grupo"], ["month", "No mês (%)", two], ["twelve", "12 meses (%)", two], ["weight", "Peso (%)", v => number(v, 1)], ["points", "Pontos no mês", v => signed(v, 2)]])),
    details("Como ler estes números", [...inflationNotes, "“1 ano antes” é a variação em 12 meses, medida um ano antes."].map(text => note(text))));
}
