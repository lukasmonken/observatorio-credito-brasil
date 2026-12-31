// PDF do boletim de juros e crédito.
import { chartSvg, escape, factList, head, row, siteLink, themed } from "./bulletin-layout.js";
import { billions, creditCodes, creditNotes, month, one, two } from "./credit-bulletin.js";
import { signed } from "./fiscal-bulletin.js";
import { number } from "./model.js";

const points = v => signed(v, 2), listed = 3, debtGroup = 3, shownMonths = 6;
export function creditHtml(bulletin, { asOf, font }) {
  const { places, business, movers, ipca } = bulletin;
  const body = rows => `<tbody>${rows.map(r => row(r)).join("")}</tbody>`, top = (labels, cells) => row([...cells, ...labels.slice(cells.length).map(() => "")], "top");
  const grouped = (labels, groups) => `<table class="accounts credit">${head(labels)}${groups.map(([title, rows]) => `<tbody>${top(labels, title)}${rows.map(r => row(r)).join("")}</tbody>`).join("")}</table>`;
  const plain = (labels, rows) => `<table class="accounts credit flat">${head(labels)}${body(rows)}</table>`;
  const moved = (title, list, none) => `<section><h2>${title}</h2>${list.length ? `<table>${head(["Modalidade", "% ao ano", "Em um ano (p.p.)"])}${body(list.slice(0, listed).map(r => [r.full, two(r.rate), points(r.change)]))}</table>` : `<p>${none}</p>`}</section>`;
  const firms = (label, rows) => `<table>${head([label, "R$ bi", "12 meses (%)", "Descontada a inflação (%)"])}${body(rows.map(r => [r.name, billions(r.stock), one(r.growth), one(r.real)]))}</table>`;
  const nominal = "A variação em 12 meses não desconta a inflação" + (ipca.date ? ` (IPCA de ${two(ipca.value)}% até ${month(ipca.date)})` : "") + ".";
  const caution = " A comparação dos atrasos em um ano passa pela mudança contábil de janeiro de 2025.";
  const levels = ["Indicador", "Último", "Mês anterior", "Um ano antes", "No mês (p.p.)", "Em um ano (p.p.)"], level = r => [r.name, two(r.now), two(r.previous), two(r.before), points(r.monthly), points(r.annual)];
  const balance = r => [r.name, billions(r.balance), one(r.monthly), one(r.annual), one(r.real)];
  return themed({ name: "Juros e crédito", title: bulletin.title, source: "Dados do Banco Central", asOf, font }, `<main class="credit-first">${factList(bulletin.facts)}
<h2>Juros, spread e inadimplência</h2>${grouped(levels, bulletin.indicators.slice(0, debtGroup).map(g => [[g.title], g.rows.map(level)]))}
<div class="pair credit-totals"><section><h2>Saldo de crédito</h2><table>${head(["Para quem", "R$ bi", "12 meses (%)", "Descontada a inflação (%)"])}${body(bulletin.balances.map(r => [r.name, billions(r.balance), one(r.annual), one(r.real)]))}</table></section>
<section><h2>Novas operações de crédito</h2><table>${head(["Para quem", "No mês (R$ bi)", "Mês anterior* (%)", "12 meses (R$ bi)", "Em um ano (%)", "Descontada a inflação (%)"])}${body(bulletin.loans.map(r => [r.name, billions(r.value), one(r.monthly), billions(r.twelve), one(r.annual), one(r.real)]))}</table></section></div>
<p class="notes">* Com ajuste sazonal, que desconta o que se repete todo ano. As duas últimas colunas comparam 12 meses com os 12 anteriores.</p></main>
<main class="second"><h2>Últimos dez anos</h2><p>No gráfico da inadimplência, a linha tracejada marca a mudança contábil de janeiro de 2025.</p><div class="charts">${bulletin.charts.map(chartSvg).join("")}</div>
<h2 class="regions">Dívida, renda e PIB (%)</h2>${plain(levels, bulletin.indicators[debtGroup].rows.map(level))}
<h2>Mês a mês</h2><p>Juros em % ao ano, inadimplência em % da dívida e variação do saldo em 12 meses, em %, sem descontar a inflação</p><table class="numbers months credit-months">${head(["Mês", "Meta Selic", "Juros, famílias", "Juros, empresas", "Inadimplência, famílias", "Inadimplência, empresas", "Saldo em 12 meses"])}${body(bulletin.months.slice(0, shownMonths).map(r => [r.name, two(r.s432), two(r.s20716), two(r.s20715), two(r.s21084), two(r.s21083), one(r.growth)]))}</table></main>
<main class="second"><h2>Modalidades com recursos livres em ${month(bulletin.date)}</h2><p>${nominal}${bulletin.crossing.detail ? caution : ""}</p>${grouped(["Modalidade", "Juros (% ao ano)", "Em um ano (p.p.)", "Saldo (R$ bi)", "12 meses (%)", "Inadimplência (%)", "Em um ano (p.p.)"],
    bulletin.modalities.map(m => [["Total, " + m.owner, "", "", billions(m.balance), one(m.growth)], m.rows.map(r => [r.name, two(r.rate), points(r.change), billions(r.balance), one(r.growth), two(r.arrears), points(r.arrearsChange)])]))}
<div class="pair">${moved("Maiores altas de juros", movers.up, "Nenhuma alta em um ano.")}${moved("Maiores quedas de juros", movers.down, "Nenhuma queda em um ano.")}</div>
<h2 class="regions">Saldo do crédito direcionado das famílias</h2>${plain(["Tipo", "R$ bilhões", "No mês (%)", "12 meses (%)", "Descontada a inflação (%)"], bulletin.directed.map(balance))}
<section class="notes">${creditNotes.slice(0, 3).map(n => `<p>${escape(n)}</p>`).join("")}<p>A lista cobre parte do crédito livre, por isso a soma das modalidades é menor que o total. A taxa anual do cartão supõe a dívida rolada por 12 meses.</p></section></main>
<main class="second"><div class="pair states credit-places"><section><h2>Crédito por estado</h2><p>Famílias e empresas, ${month(places.date)}, da maior para a menor inadimplência. A variação do saldo não desconta a inflação.${bulletin.crossing.states ? caution : ""}</p><table>${head(["Estado", "Saldo (R$ bi)", "12 meses (%)", "Inadim&shy;plência (%)", "Em um ano (p.p.)"])}${body([places.brazil, ...places.states].map(r => [r.name, number(r.balance, 1), one(r.growth), two(r.default), points(r.change)]))}</table></section>
<section><h2>Crédito a empresas e governos</h2><p>Saldo em ${month(business.date)}</p>${firms("Setor", [business.total, ...business.sectors])}
<h2>Atividades com maior saldo</h2><p>As dez maiores dentro dos setores</p><div class="credit-plain">${firms("Atividade", business.activities)}</div></section></div>
<section class="notes">${creditNotes.slice(3).map(n => `<p>${escape(n)}</p>`).join("")}<p>Fontes: BCB/SGS ${creditCodes.join(", ")}, e as séries de crédito por modalidade, por estado e por atividade econômica do Banco Central. ${siteLink}</p></section></main>`);
}
