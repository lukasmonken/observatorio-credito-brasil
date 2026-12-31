// PDF do boletim de setor externo.
import { escape, chartSvg, factList, head, row, siteLink, themed } from "./bulletin-layout.js";
import { bi, change, externalCodes, externalNotes, four, part, two } from "./external-bulletin.js";

export function externalHtml(bulletin, { asOf, font }) {
  const { trade } = bulletin, day = date => date.split("-").reverse().join("/"), when = trade.date.slice(5, 7) + "/" + trade.date.slice(0, 4);
  const body = rows => `<tbody>${rows.map(r => row(r)).join("")}</tbody>`, closed = rows => `<tbody>${rows.map((r, i) => row(r, i === rows.length - 1 ? "total" : "")).join("")}</tbody>`;
  const products = (title, list) => `<h2>${title}</h2><p>US$ bilhões, pelos registros do MDIC até ${when}. A parte é sobre o total em 12 meses.</p><table class="numbers trade">${head(["Grupo de produtos (SH2)", "No mês", "Mesmo mês, um ano antes", "12 meses", "Parte (%)"])}${closed(list.map(r => [r.name, bi(r.now), bi(r.before), bi(r.twelve), part(r.share)]))}</table>`;
  const notes = externalNotes(bulletin).map(n => `<p>${escape(n)}</p>`);
  return themed({ name: "Setor externo", title: bulletin.title, source: "Dados do Banco Central e do MDIC", asOf, font }, `<main>${factList(bulletin.facts)}
<h2>Comércio de bens e transações correntes</h2><p>US$ bilhões, pelo balanço de pagamentos do Banco Central</p><table class="numbers">${head(["Conta", "No mês", "No ano", "12 meses", "12 meses, um ano antes"])}${body(bulletin.accounts.map(r => [r.name, bi(r.month), bi(r.year), bi(r.twelve), bi(r.before)]))}</table>
<h2>Dólar e reservas</h2><table class="debt">${head(["Indicador", "Referência", "Último", "Mês anterior", "Um ano antes"])}${body(bulletin.levels.map(r => [r.name, r.reference, r.format(r.now), r.format(r.previous), r.format(r.before)]))}</table>
<h2>Outras moedas em reais</h2><p>Média do mês, em R$. Alta quer dizer que a moeda ficou mais cara em reais.</p><table class="numbers months">${head(["Moeda", "No mês", "Mês anterior", "Um ano antes", "Em um ano (%)"])}${body(bulletin.quotes.map(r => [r.name, four(r.now), four(r.previous), four(r.before), change(r.change)]))}</table></main>
<main class="second"><h2>Últimos dez anos</h2><p>Valores em dólares da época, sem correção pela inflação</p><div class="charts">${bulletin.charts.map(chartSvg).join("")}</div>
<h2 class="regions">Mês a mês</h2><p>Dólar em R$, na média do mês. As outras colunas estão em US$ bilhões.</p><table class="numbers months wide">${head(["Mês", "Dólar", "Exportações", "Importações", "Saldo comercial", "Transações correntes", "Reservas"])}${body(bulletin.months.map(r => [r.name, two(r.dollar), bi(r.exports), bi(r.imports), bi(r.balance), bi(r.current), bi(r.reserves)]))}</table></main>
<main class="second"><h2>Parceiros comerciais em 12 meses</h2><p>US$ bilhões, pelos registros do MDIC até ${when}. A parte é sobre a soma de exportações e importações.</p><table class="numbers trade">${head(["Parceiro", "Exportações", "Importações", "Saldo", "Parte (%)"])}${closed(trade.partners.map(r => [r.name, bi(r.twelve.exports), bi(r.twelve.imports), bi(r.twelve.balance), part(r.share)]))}</table>
<h2>Parceiros comerciais em ${when}</h2><p>US$ bilhões no mês, pelos registros do MDIC. “Um ano antes” é o mesmo mês do ano anterior.</p><table class="numbers trade flows">${head(["Parceiro", "Exportações", "Um ano antes", "Importações", "Um ano antes"])}${closed(trade.partners.map(r => [r.name, bi(r.now.exports), bi(r.before.exports), bi(r.now.imports), bi(r.before.imports)]))}</table>
<section class="notes">${notes.slice(0, 4).join("")}</section></main>
<main class="second">${products("O que o Brasil exporta", trade.exports)}
${products("O que o Brasil importa", trade.imports)}
<section class="notes">${notes.slice(4).join("")}<p>Fontes: BCB/SGS ${externalCodes.join(", ")}, BCB/PTAX e MDIC, Comex Stat (publicação de ${day(trade.published)}). ${siteLink}</p></section></main>`);
}
