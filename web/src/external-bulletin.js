// Boletim de setor externo. A página e o PDF usam os mesmos valores.
import { editionCount, indexRows, monthName } from "./bulletin-data.js";
import { summarize } from "./comex.js";
import { currencies, quoteDay } from "./exchange.js";
import { signed } from "./fiscal-bulletin.js";
import { finite, monthDate, monthNumber, number, readable } from "./model.js";
import { shareHash } from "./share.js";

export const externalFile = date => "boletim/setor-externo-" + date.slice(0, 7) + ".pdf";
const dollar = 3698, reserves = 3546, balance = 22707, current = 22701;
const flows = [[22708, "Exportações de bens"], [22709, "Importações de bens"], [balance, "Saldo comercial de bens"], [current, "Transações correntes"]];
export const externalCodes = [dollar, reserves, ...flows.map(([code]) => code)].sort((a, b) => a - b);
const others = "Demais parceiros", shownProducts = 12, foreign = ["EUR", "GBP", "JPY", "CHF", "CAD", "AUD"];
// Nomes curtos dos capítulos cujo nome oficial é longo ou perderia parte importante. Os outros usam o começo do nome oficial.
export const chapters = {
  "02": "Carnes e miudezas", "03": "Peixes, crustáceos e moluscos", "04": "Laticínios, ovos e mel", "05": "Outros produtos de origem animal", "07": "Hortaliças, raízes e tubérculos",
  11: "Produtos de moagem, malte e amidos", 12: "Soja e outras sementes", 13: "Gomas, resinas e extratos vegetais", 14: "Outros produtos de origem vegetal", 15: "Gorduras, óleos e ceras animais e vegetais",
  16: "Preparações de carne e de peixe", 17: "Açúcares e confeitaria", 19: "Preparações de cereais, farinhas e leite", 20: "Preparações de frutas e hortaliças", 23: "Farelos e ração animal",
  25: "Sal, enxofre, pedras, gesso e cimento", 26: "Minérios, escórias e cinzas", 27: "Petróleo e outros combustíveis", 28: "Produtos químicos inorgânicos", 30: "Produtos farmacêuticos", 31: "Adubos",
  32: "Tintas, corantes e taninos", 33: "Perfumes, cosméticos e óleos essenciais", 34: "Sabões, ceras e produtos de limpeza", 35: "Colas, enzimas, proteínas e amidos", 36: "Explosivos, fósforos e fogos de artifício",
  38: "Produtos químicos diversos", 42: "Artigos de couro, malas e bolsas", 47: "Celulose e papel para reciclar", 49: "Livros, jornais e outros impressos", 51: "Lã, pelos e tecidos de crina",
  56: "Feltros, falsos tecidos e cordas", 57: "Tapetes e revestimentos têxteis de piso", 58: "Tecidos especiais, rendas e bordados", 59: "Tecidos impregnados ou revestidos", 61: "Roupas e acessórios de malha", 62: "Roupas e acessórios, exceto de malha", 63: "Outros artigos têxteis prontos e usados",
  66: "Guarda-chuvas, bengalas e chicotes", 67: "Penas, flores artificiais e obras de cabelo", 68: "Obras de pedra, gesso, cimento e mica", 71: "Ouro, pedras e metais preciosos", 72: "Ferro e aço", 73: "Obras de ferro e aço",
  82: "Ferramentas, cutelaria e talheres", 84: "Máquinas e equipamentos mecânicos", 85: "Máquinas elétricas e eletrônicos", 86: "Veículos e material para ferrovias", 87: "Veículos, tratores e peças",
  88: "Aeronaves, aparelhos espaciais e peças", 89: "Embarcações e estruturas flutuantes", 90: "Instrumentos médicos, ópticos e de medida", 94: "Móveis, iluminação e pré-fabricados", 95: "Brinquedos, jogos e artigos esportivos",
};

const month = date => date.slice(5, 7) + "/" + date.slice(0, 4);
const back = (date, n) => monthDate(monthNumber(date) - n);
const one = v => signed(v, 1);
// Valores guardados em US$ milhões, mostrados em bilhões.
export const bi = v => finite(v) ? number(v / 1000) : "—";
export const two = v => number(v), four = v => number(v, 4), part = v => number(v, 1), change = one;

// O saldo comercial do Banco Central define a edição.
export function externalEditions(rows) {
  const last = rows.filter(r => r.code === balance && finite(r.original)).map(r => r.date).sort().at(-1);
  return last ? Array.from({ length: editionCount }, (_, i) => back(last, i)) : [];
}

// Média, em reais, dos fechamentos de um mês encerrado.
export function monthlyQuote({ codes, dates, series }, code, date) {
  const next = back(date, -1), values = dates.at(-1) >= next ? series[codes[code]].slice(quoteDay(dates, date.slice(0, 8) + "00") + 1, quoteDay(dates, date.slice(0, 8) + "31") + 1).filter(finite) : [];
  return values.length ? Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(8)) : null;
}

// Comércio do MDIC em US$ milhões, por parceiro e por produto, até o último mês publicado da edição.
function tradeDetail(comex, edition) {
  const at = comex.months.findLastIndex(m => m <= edition);
  const sum = (list, end, count) => {
    if (at < 0 || end - count + 1 < 0) return { exports: null, imports: null, balance: null };
    let exports = 0, imports = 0;
    for (let i = end - count + 1; i <= end; i++) { const v = summarize(list, i); exports += v.exports; imports += v.imports; }
    return { exports: exports / 1e6, imports: imports / 1e6, balance: (exports - imports) / 1e6 };
  };
  const line = (name, list) => ({ name, now: sum(list, at, 1), before: sum(list, at - 12, 1), twelve: sum(list, at, 12) });
  const total = line("Total", comex.series), share = (v, whole) => finite(v) && whole ? 100 * v / whole : null;
  const both = t => finite(t.exports) ? t.exports + t.imports : null, size = t => both(t.twelve) ?? both(t.now) ?? 0;
  const partners = comex.countries.map(name => line(name, comex.series.filter(s => s[0] === name))).sort((a, b) => (a.name === others) - (b.name === others) || size(b) - size(a))
    .concat(total).map(r => ({ ...r, share: share(both(r.twelve), both(total.twelve)) }));
  const chapter = code => (chapters[code] || comex.products[code].split(";")[0].replace(/, e suas partes$|\.$/, "")) + " (" + code + ")";
  const lines = Object.keys(comex.products).filter(code => code !== "NA").map(code => ({ code, ...line(chapter(code), comex.series.filter(s => s[1] === code)) }));
  // O que não cabe na lista, com a pequena diferença sem capítulo, fecha o total em "Demais grupos".
  const products = key => {
    const pick = r => ({ code: r.code, name: r.name, now: r.now[key], before: r.before[key], twelve: r.twelve[key] }), whole = pick(total);
    const shown = lines.map(pick).sort((a, b) => (b.twelve ?? b.now ?? 0) - (a.twelve ?? a.now ?? 0)).slice(0, shownProducts);
    const rest = k => finite(whole[k]) ? shown.reduce((t, r) => t - r[k], whole[k]) : null;
    return [...shown, { name: "Demais grupos", now: rest("now"), before: rest("before"), twelve: rest("twelve") }, whole].map(r => ({ ...r, share: share(r.twelve, whole.twelve) }));
  };
  return { date: at < 0 ? edition : comex.months[at], published: comex.source_updated_at, partial: at < 12, late: at >= 0 && comex.months[at] < edition, partners, exports: products("exports"), imports: products("imports") };
}

export function buildExternal(index, { comex, rates }, edition) {
  const read = (code, date, metric = "original") => { const v = index.get(code)?.get(date)?.[metric]; return finite(v) ? v : null; };
  const latest = code => [...(index.get(code)?.values() || [])].filter(r => finite(r.original) && r.date <= edition).map(r => r.date).sort().at(-1) || edition;
  const accounts = flows.map(([code, label]) => {
    const date = latest(code), late = date < edition ? " (até " + month(date) + ")" : "";
    return { code, date, label, late, name: label + late, month: read(code, date), year: read(code, date, "sum_ytd"), twelve: read(code, date, "sum12"), before: read(code, back(date, 12), "sum12") };
  });
  const level = (name, code, format) => { const date = latest(code), [now, previous, before] = [0, 1, 12].map(n => read(code, back(date, n))); return { name, code, format, date, reference: month(date), now, previous, before }; };
  const closing = date => { const i = quoteDay(rates.dates, date.slice(0, 8) + "31"); return rates.dates.at(-1) >= back(date, -1) && rates.dates[i]?.slice(0, 7) === date.slice(0, 7) ? rates.series[rates.codes.USD][i] : null; };
  const levels = [level("Dólar, média do mês (R$)", dollar, two),
    { name: "Dólar, último dia útil do mês (R$)", format: two, date: edition, reference: month(edition), now: closing(edition), previous: closing(back(edition, 1)), before: closing(back(edition, 12)) },
    level("Reservas internacionais (US$ bilhões)", reserves, bi)];
  const months = Array.from({ length: 13 }, (_, i) => back(edition, i)).map(date => ({ date, name: month(date), dollar: read(dollar, date), exports: read(22708, date), imports: read(22709, date), balance: read(balance, date), current: read(current, date), reserves: read(reserves, date) }));

  // Moeda de valor baixo aparece por 100 unidades, como no conversor.
  const quotes = foreign.map(code => {
    const per = code === "JPY" ? 100 : 1, at = n => { const v = monthlyQuote(rates, code, back(edition, n)); return finite(v) ? per * v : null; }, { name } = currencies.get(code);
    const [now, previous, before] = [0, 1, 12].map(at);
    return { code, name: per > 1 ? name + " (100)" : name, now, previous, before, change: finite(now) && before ? 100 * (now / before - 1) : null };
  });

  const dates = Array.from({ length: 121 }, (_, i) => back(edition, 120 - i)), points = value => dates.map(date => ({ date, value: value(date) }));
  const billions = (code, metric) => points(date => { const v = read(code, date, metric); return finite(v) ? v / 1000 : null; });
  const charts = [
    { title: "Dólar, média do mês (R$)", points: points(date => read(dollar, date)) },
    { title: "Euro, média do mês (R$)", points: points(date => monthlyQuote(rates, "EUR", date)) },
    { title: "Comércio de bens em 12 meses (US$ bilhões)", digits: 1, lines: [{ name: "Exportações", points: billions(22708, "sum12") }, { name: "Importações", points: billions(22709, "sum12") }] },
    { title: "Saldo comercial em 12 meses (US$ bilhões)", digits: 1, points: billions(balance, "sum12") },
    { title: "Transações correntes em 12 meses (US$ bilhões)", digits: 1, points: billions(current, "sum12") },
    { title: "Reservas internacionais (US$ bilhões)", digits: 1, points: billions(reserves, "original") }];

  const trade = tradeDetail(comex, edition), [sold, bought, net, account] = accounts, [price, , stock] = levels;
  const money = v => "US$ " + number(Math.abs(v) / 1000, 1) + " bi", flat = v => Number((v / 1000).toFixed(1)) === 0;
  // Com o mesmo sinal, o verbo aparece uma vez só: "Subiu 1,0% em um mês e 2,0% em um ano."
  const compared = (r, [up, down, stable]) => {
    let last = "";
    const text = [[r.previous, "em um mês"], [r.before, "em um ano"]].filter(([v]) => v).map(([v, span]) => {
      const c = Number((100 * (r.now / v - 1)).toFixed(1)), verb = c > 0 ? up : c < 0 ? down : stable, said = verb === last;
      last = verb;
      return [said ? "" : verb, c ? number(Math.abs(c), 1) + "%" : "", span].filter(Boolean).join(" ");
    }).join(" e ");
    return text && " " + text[0].toUpperCase() + text.slice(1) + ".";
  };
  const side = v => flat(v) ? "perto de zero" : (v > 0 ? "positivo" : "negativo") + " em " + money(v);
  const result = v => flat(v) ? "saldo perto de zero" : (v > 0 ? "superávit" : "déficit") + " de " + money(v);
  const distance = (now, before) => flat(now - before) ? "Um ano antes, o valor era praticamente o mesmo." : `São ${money(now - before)} a ${now > before ? "mais" : "menos"} que um ano antes.`;
  const top = key => trade.partners.filter(r => r.name !== others && r.name !== "Total" && finite(r.twelve[key])).sort((a, b) => b.twelve[key] - a.twelve[key])[0], whole = trade.partners.at(-1).twelve;
  const destination = top("exports"), origin = top("imports"), until = r => " em 12 meses" + r.late;
  const facts = [
    ...(finite(price.now) ? [`O dólar custou, em média, R$ ${two(price.now)} em ${monthName(price.date)}.${compared(price, ["subiu", "caiu", "ficou estável"])}`] : []),
    ...(finite(sold.month) && finite(bought.month) && finite(net.month) && sold.date === net.date && bought.date === net.date
      ? [`O Brasil exportou ${money(sold.month)} em bens e importou ${money(bought.month)} em ${monthName(net.date)}. O saldo comercial ficou ${side(net.month)}.`] : []),
    ...(finite(net.twelve) ? [`O saldo comercial${until(net)} ficou ${side(net.twelve)}.${finite(net.before) ? " " + distance(net.twelve, net.before) : ""}`] : []),
    ...(finite(account.twelve) ? [`As transações correntes, que somam bens, serviços e rendas, tiveram ${result(account.twelve)}${until(account)}.${finite(account.before) ? ` Um ano antes, houve ${result(account.before)}.` : ""}`] : []),
    ...(finite(stock.now) ? [`As reservas internacionais fecharam ${monthName(stock.date)} em ${money(stock.now)}.${compared(stock, ["subiram", "caíram", "ficaram estáveis"])}`] : []),
    ...(destination && whole.exports && whole.imports ? [`Pelos registros do MDIC em 12 meses${trade.late ? " até " + month(trade.date) : ""}, o maior destino das exportações foi ${destination.name}, com ${part(100 * destination.twelve.exports / whole.exports)}% do total. Na origem das importações, o primeiro lugar foi ${origin.name}, com ${part(100 * origin.twelve.imports / whole.imports)}%.`] : []),
  ];
  return { edition, title: monthName(edition), accounts, levels, months, quotes, charts, trade, facts };
}

export const externalNotes = ({ edition, trade }) => [
  "Os valores em dólares são os da época, sem correção pela inflação.",
  "O saldo comercial é a diferença entre exportações e importações. As transações correntes somam também serviços e rendas, como viagens, juros e lucros. Valor negativo é déficit.",
  "O Banco Central conta os bens que mudam de dono entre residentes e não residentes. O MDIC conta os que passam pela alfândega. Por isso, os totais das duas fontes são diferentes.",
  "O dólar e as outras moedas usam a cotação de venda, na média dos dias úteis do mês. Alta é moeda mais cara em reais.",
  "As reservas são o saldo no fim do mês. Mudam também com o preço dos ativos e o câmbio, e não só com compras e vendas de dólares.",
  "Parceiros e produtos usam valores FOB, sem frete e seguro internacionais. A lista traz os 12 maiores parceiros nos 24 meses da base do MDIC. O número ao lado do produto é o capítulo do Sistema Harmonizado (SH2), com nome encurtado.",
  ...(trade.late ? [`Os dados do MDIC desta edição vão até ${month(trade.date)}. Os do Banco Central, até ${month(edition)}.`] : []),
  ...(trade.partial ? ["A base do MDIC não cobre todo o período desta edição. O valor que falta aparece como “—”."] : []),
  "As fontes revisam os dados, e as edições são refeitas a cada atualização.",
];

const cache = new WeakMap();
export function renderExternalBulletin({ main, data, el, select, state, metric, message, note, details, table }) {
  const list = externalEditions(data.rows);
  if (!list.length) return void main.append(message("O boletim de setor externo aguarda uma coleta validada do Banco Central."));
  main.append(el("div", { class: "filters" }, select("bulletin-external", "Edição", list.map(m => [m, month(m)]), list[0])));
  if (!cache.has(data.rows)) cache.set(data.rows, indexRows(data.rows));
  const bulletin = buildExternal(cache.get(data.rows), { comex: data.comex, rates: data.exchange_rates }, state["bulletin-external"]), file = externalFile(bulletin.edition);
  const { trade, levels: [price, , stock], accounts: [, , net, account] } = bulletin, section = (title, rows, columns, kind = "") => el("section", { class: "compare-table bulletin-group bulletin-even" + kind }, el("h4", {}, title), table(rows, columns));
  const usd = v => readable(v, "US$ milhões"), real = v => finite(v) ? "R$ " + two(v) : "—", year = r => month(r.date) + " · Um ano antes: ";
  const partners = trade.partners.map(({ name, share, now, before, twelve }) => ({ name, share, ...twelve, sold: now.exports, soldBefore: before.exports, bought: now.imports, boughtBefore: before.imports }));
  const products = [["now", "No mês", bi], ["before", "1 ano antes", bi], ["twelve", "12 meses", bi], ["share", "Parte (%)", part]], when = month(trade.date);
  main.append(el("h3", {}, "Setor externo · " + bulletin.title),
    el("div", { class: "kpis" }, metric("Dólar, média do mês", real(price.now), year(price) + real(price.before)), metric("Saldo comercial em 12 meses", usd(net.twelve), year(net) + usd(net.before)),
      metric("Transações correntes em 12 meses", usd(account.twelve), year(account) + usd(account.before)), metric("Reservas internacionais", usd(stock.now), year(stock) + usd(stock.before))),
    el("div", { class: "actions" }, el("a", { class: "button", href: "./" + file, download: file.split("/")[1] }, "Baixar boletim · PDF"),
      el("a", { class: "text-link", href: shareHash("external", {}) }, "Abrir setor externo e câmbio")),
    note("Quatro páginas: dólar, comércio e reservas, gráficos de dez anos, parceiros e produtos. Uma edição nova aparece quando o Banco Central publica o saldo comercial do mês."),
    el("ul", { class: "bulletin-facts" }, bulletin.facts.map(text => el("li", {}, text))),
    details("Ver todos os números",
      section("Comércio e transações correntes, pelo Banco Central (US$ bilhões)", bulletin.accounts, [["name", "Conta"], ["month", "No mês", bi], ["year", "No ano", bi], ["twelve", "12 meses", bi], ["before", "1 ano antes", bi]]),
      section("Dólar e reservas", bulletin.levels.map(r => ({ name: r.name + (r.date < bulletin.edition ? " (até " + r.reference + ")" : ""), now: r.format(r.now), previous: r.format(r.previous), before: r.format(r.before) })), [["name", "Indicador"], ["now", "No mês"], ["previous", "Mês anterior"], ["before", "1 ano antes"]]),
      section("Mês a mês (dólar em R$, demais em US$ bilhões)", bulletin.months, [["name", "Mês"], ["dollar", "Dólar", two], ["balance", "Saldo comercial", bi], ["current", "Trans. correntes", bi]], " bulletin-months"),
      section("Outras moedas, média do mês (R$)", bulletin.quotes, [["name", "Moeda"], ["now", "No mês", four], ["before", "1 ano antes", four], ["change", "Em um ano (%)", change]]),
      section("Exportações (vendas) e importações (compras) por parceiro, em 12 meses até " + when + ", pelo MDIC (US$ bilhões)", partners, [["name", "Parceiro"], ["exports", "Vendas", bi], ["imports", "Compras", bi], ["balance", "Saldo", bi], ["share", "Parte (%)", part]], " bulletin-months"),
      section("Exportações (vendas) e importações (compras) por parceiro, em " + when + ", pelo MDIC (US$ bilhões)", partners, [["name", "Parceiro"], ["sold", "Vendas", bi], ["soldBefore", "1 ano antes", bi], ["bought", "Compras", bi], ["boughtBefore", "1 ano antes", bi]], " bulletin-months"),
      section("Produtos exportados até " + when + ", pelo MDIC (US$ bilhões)", trade.exports, [["name", "Produto"], ...products]),
      section("Produtos importados até " + when + ", pelo MDIC (US$ bilhões)", trade.imports, [["name", "Produto"], ...products])),
    details("Como ler estes números", [...externalNotes(bulletin), "Nos quadros de parceiros e produtos, “1 ano antes” é o mesmo mês do ano anterior. No comércio pelo Banco Central, são os 12 meses anteriores."].map(text => note(text))));
}
