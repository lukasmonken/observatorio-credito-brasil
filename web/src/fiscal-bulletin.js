// Boletim de contas públicas. A página e o PDF usam os mesmos valores.
import { editionCount, indexRows, monthName, show } from "./bulletin-data.js";
import { finite, monthDate, monthNumber, number } from "./model.js";
import { latest, partsOf, total } from "./public-accounts.js";
import { shareHash } from "./share.js";

export const fiscalFile = date => "boletim/contas-publicas-" + date.slice(0, 7) + ".pdf";
export const fiscalEditions = base => base.dates.slice(-editionCount).reverse();
const mainAccounts = ["1", "2", "3", "4", "5", "9", "10"];
// Séries do Banco Central para todo o setor público. Nelas, valor positivo é déficit.
const debts = [[13762, "Dívida bruta"], [4513, "Dívida líquida"], [5793, "Déficit primário em 12 meses"], [5760, "Juros em 12 meses"], [5727, "Déficit com os juros em 12 meses"]];
const month = date => date.slice(5, 7) + "/" + date.slice(0, 4);
const shownParts = 10;

export const bn = v => finite(v) ? number(v / 1000) : "—";
export const signed = (v, digits = 1) => finite(v) ? (Number(v.toFixed(digits)) > 0 ? "+" : "") + number(v, digits) : "—";
// Variação grande dispensa a casa decimal. Acima de 999%, a conta partiu de quase zero e o número exato não informa.
export const percent = v => v > 999 ? "> 999" : signed(v, Math.abs(v) >= 100 ? 0 : 1);
export const amount = v => !finite(v) ? "—" : Math.abs(v) >= 999950 ? "R$ " + number(v / 1e6) + " tri" : Math.abs(v) >= 999.95 ? "R$ " + number(v / 1000, 1) + " bi" : "R$ " + number(v, 1) + " mi";

export function buildFiscal(base, index, edition) {
  const i = base.dates.indexOf(edition), scale = base.factors[i];
  // Valores em reais do mês da edição: a correção vai só até ali.
  const sum = (account, j, period) => { const v = total(base, account, j, period, true); return finite(v) ? v / scale : null; };
  const account = code => base.accounts.find(a => a.code === code);
  const line = part => {
    const at = latest(account(part.code), i);
    return { code: part.code, name: part.name, share: part.share, change: part.change, at: base.dates[at], late: at < i,
      month: sum(account(part.code), at, "month"), year: sum(account(part.code), at, "year"), twelve: sum(account(part.code), at, "rolling"), before: sum(account(part.code), at - 12, "rolling") };
  };
  const open = code => partsOf(base, code, i, "rolling", true);
  const main = mainAccounts.map(code => line(open(code).parent)), find = code => main.find(r => r.code === code);

  // Abaixo de R$ 5 milhões, a conta apareceria como 0,00.
  // Cada bloco traz a conta e suas partes. A parte é sempre sobre a receita ou a despesa total.
  const blocks = root => {
    const whole = find(root).twelve, share = row => ({ ...row, share: 100 * row.twelve / whole });
    return open(root).parts.flatMap(top => {
      const opened = open(top.code).parts, ministries = top.code === "4.4";
      return (ministries ? opened.map(area => [{ ...area, name: "Ministérios: " + area.name[0].toLowerCase() + area.name.slice(1) }, open(area.code).parts]) : [[top, opened]]).map(([head, parts]) => {
        const rows = parts.map(line), rest = rows.slice(shownParts), add = key => rest.reduce((t, r) => t + (r[key] || 0), 0);
        const others = rest.length > 1 ? [{ name: "Outras " + rest.length + " contas", month: add("month"), twelve: add("twelve"), before: add("before"), change: add("before") > 0 ? 100 * (add("twelve") / add("before") - 1) : null }] : rest;
        return { ...share({ ...line(head), name: head.name }), rows: [...rows.slice(0, shownParts), ...others].map(share) };
      });
    }).filter(b => Math.abs(b.twelve) >= 5).sort((a, b) => b.twelve - a.twelve);
  };
  const revenue = blocks("1"), expense = blocks("4");

  // O que mais mudou, em reais. INSS e servidores entram como uma conta só.
  const movers = (list, label) => list.flatMap(b => b.rows.length && !/^(1\.3|4\.1)$/.test(b.code) ? b.rows.filter(r => r.code).map(r => ({ ...r, name: label(r) })) : [b])
    .filter(r => finite(r.before)).map(r => ({ ...r, difference: r.twelve - r.before })).sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference)).slice(0, 8).sort((a, b) => b.difference - a.difference);
  const area = r => r.name + (r.code.startsWith("4.4.1") ? " (obrigatórias)" : r.code.startsWith("4.4.2") ? " (não obrigatórias)" : "");

  const back = n => monthDate(monthNumber(edition) - n), read = (code, date) => index.get(code)?.get(date)?.original ?? null;
  const debt = debts.map(([code, name]) => {
    const date = [...(index.get(code)?.values() || [])].filter(r => finite(r.original) && r.date <= edition).map(r => r.date).sort().at(-1);
    const values = date ? [0, 1, 12].map(n => read(code, monthDate(monthNumber(date) - n))) : [null, null, null];
    return { code, name, date, reference: date ? month(date) : "—", values, value: show(values[0], "%"), previous: show(values[1], "%"), year: show(values[2], "%") };
  });

  const dates = Array.from({ length: 121 }, (_, n) => back(120 - n));
  const treasury = (code, divisor) => dates.map(date => { const j = base.dates.indexOf(date), v = j < 0 || j > latest(account(code), i) ? null : sum(account(code), j, "rolling"); return { date, value: finite(v) ? v / divisor : null }; });
  const central = code => dates.map(date => ({ date, value: read(code, date) }));
  const charts = [
    { title: "Receita líquida e despesa em 12 meses (R$ trilhões)", lines: [{ name: "Receita líquida", points: treasury("3", 1e6) }, { name: "Despesa total", points: treasury("4", 1e6) }] },
    { title: "Resultado primário em 12 meses (R$ bilhões)", points: treasury("5", 1e3), digits: 1 },
    { title: "Dívida bruta (% do PIB)", points: central(13762) }, { title: "Dívida líquida (% do PIB)", points: central(4513) },
    { title: "Juros da dívida em 12 meses (% do PIB)", points: central(5760) }, { title: "Déficit com os juros em 12 meses (% do PIB)", points: central(5727) }];

  const [net, spent, primary, interest] = ["3", "4", "5", "9"].map(find), gross = debt[0];
  const moved = r => !finite(r.change) ? "" : Math.abs(r.change) < 0.05 ? ", o mesmo valor de um ano antes, já descontada a inflação" : `, ${r.change > 0 ? "alta" : "queda"} de ${number(Math.abs(r.change), 1)}% em um ano, já descontada a inflação`;
  const balance = v => (v < 0 ? "déficit" : "superávit") + " de " + amount(Math.abs(v));
  const facts = [
    `A receita líquida somou ${amount(net.twelve)} em 12 meses${moved(net)}.`,
    `A despesa somou ${amount(spent.twelve)}${moved(spent)}.`,
    `O resultado primário foi um ${balance(primary.twelve)}. Um ano antes, houve ${balance(primary.before)}.`,
    ...(finite(interest.twelve) ? [`Os juros da dívida custaram ${amount(Math.abs(interest.twelve))} em 12 meses${interest.late ? ", até " + month(interest.at) : ""}.`] : []),
    ...(finite(gross.values[0]) ? [`A dívida bruta estava em ${gross.value} do PIB em ${gross.reference}${finite(gross.values[2]) ? `, ante ${gross.year} um ano antes` : ""}.`] : []),
  ];
  return { edition, title: monthName(edition), prices: month(edition), main, debt, revenue, expense, charts, facts,
    movers: { revenue: movers(revenue, r => r.name), expense: movers(expense, area) } };
}

export const fiscalNotes = bulletin => [
  "Receitas e despesas são do governo federal: Tesouro Nacional, Previdência Social e Banco Central. A dívida e os déficits em % do PIB abrangem também estados e municípios. A dívida líquida e os déficits incluem ainda empresas estatais.",
  `Valores somados ao longo do tempo estão em reais de ${bulletin.prices}, corrigidos pelo IPCA. As variações já descontam a inflação.`,
  "Resultado primário é a receita líquida menos a despesa, sem os juros. No quadro em reais, valor negativo é déficit. No quadro em % do PIB, déficit aparece positivo.",
  "Saúde e educação aparecem em mais de uma conta. As áreas não incluem os salários dos servidores.",
  "As fontes revisam os dados, e as edições são refeitas a cada atualização.",
];
export const mainName = r => r.name + (r.late ? " (até " + month(r.at) + ")" : "");

const cache = new WeakMap();
export function renderFiscalBulletin({ main, data, el, select, state, metric, note, details, table }) {
  const base = data.public_accounts, months = fiscalEditions(base);
  main.append(el("div", { class: "filters" }, select("bulletin-fiscal", "Edição", months.map(m => [m, month(m)]), months[0])));
  if (!cache.has(data.rows)) cache.set(data.rows, indexRows(data.rows));
  const bulletin = buildFiscal(base, cache.get(data.rows), state["bulletin-fiscal"]), file = fiscalFile(bulletin.edition);
  const card = code => { const r = bulletin.main.find(m => m.code === code); return metric(r.name + " em 12 meses", amount(r.twelve), "Um ano antes: " + amount(r.before)); };
  const gross = bulletin.debt[0], section = (title, rows, columns) => el("section", { class: "compare-table bulletin-group" }, el("h4", {}, title), table(rows, columns));
  const list = blocks => blocks.flatMap(b => [b, ...b.rows.map(r => ({ ...r, name: "– " + r.name }))]);
  const columns = [["name", "Conta"], ["month", "No mês (R$ bi)", bn], ["twelve", "12 meses (R$ bi)", bn], ["share", "Parte (%)", v => number(v, 1)], ["change", "1 ano (%)", percent]];
  const changed = [["name", "Conta"], ["twelve", "12 meses (R$ bi)", bn], ["difference", "Diferença (R$ bi)", v => signed(v / 1000, 2)]];
  main.append(el("h3", {}, "Contas públicas · " + bulletin.title),
    el("div", { class: "kpis" }, card("3"), card("4"), card("5"), metric("Dívida bruta (% do PIB)", gross.value, gross.reference + " · Um ano antes: " + gross.year)),
    el("div", { class: "actions" }, el("a", { class: "button", href: "./" + file, download: file.split("/")[1] }, "Baixar boletim · PDF"),
      el("a", { class: "text-link", href: shareHash("fiscal", { "fiscal-view": "contas", "accounts-date": bulletin.edition }) }, "Abrir as contas em detalhe")),
    note("Quatro páginas: principais números, gráficos de dez anos, de onde vem o dinheiro e para onde ele vai. Uma edição nova aparece quando o Tesouro publica o mês."),
    el("ul", { class: "bulletin-facts" }, bulletin.facts.map(text => el("li", {}, text))),
    details("Ver todos os números",
      section("Receitas, despesas e resultado", bulletin.main.map(r => ({ ...r, name: mainName(r) })), [["name", "Conta"], ["month", "No mês (R$ bi)", bn], ["twelve", "12 meses (R$ bi)", bn], ["before", "1 ano antes (R$ bi)", bn]]),
      section("Dívida e déficit do setor público, em % do PIB", bulletin.debt, [["name", "Indicador"], ["reference", "Referência"], ["value", "Último"], ["year", "Um ano antes"]]),
      section("De onde vem o dinheiro", list(bulletin.revenue), columns), section("Para onde vai o dinheiro", list(bulletin.expense), columns),
      section("Receitas que mais mudaram em um ano", bulletin.movers.revenue, changed), section("Despesas que mais mudaram em um ano", bulletin.movers.expense, changed)),
    details("Como ler estes números", [...fiscalNotes(bulletin), "No quadro em reais, “1 ano antes” é a soma dos 12 meses anteriores."].map(text => note(text))));
}
