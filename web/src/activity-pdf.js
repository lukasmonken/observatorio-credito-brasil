// PDF do boletim de PIB e atividade.
import { activityCodes, activityNotes, one } from "./activity-bulletin.js";
import { chartSvg, escape, factList, head, row, siteLink, themed } from "./bulletin-layout.js";
import { number } from "./model.js";

export function activityHtml(bulletin, { asOf, font }) {
  const { shops, produced, five, parts } = bulletin;
  const component = r => [r.name, one(r.annual), one(r.year), one(r.twelve), one(r.before)];
  const body = rows => `<tbody>${rows.map(r => row(r)).join("")}</tbody>`;
  const grouped = (kind, labels, cells) => `<table class="accounts ${kind}">${head(labels)}${parts.map(p => `<tbody>${row([p.title, ...labels.slice(1).map(() => "")], "top")}${p.rows.map(r => row(cells(r))).join("")}</tbody>`).join("")}</table>`;
  return themed({ name: "PIB e atividade", title: bulletin.title, source: "Dados do IBGE e do Banco Central", asOf, font }, `<main>${factList(bulletin.facts)}
<h2>PIB por trimestre</h2><p>Variação em %</p><table class="numbers months">${head(["Trimestre", "Sobre o trimestre anterior", "Em um ano", "No ano", "4 trimestres"])}${body(bulletin.quarters.map(r => [r.name, one(r.change), one(r.annual), one(r.year), one(r.twelve)]))}</table>
<h2>Atividade no mês</h2><p>Variação em %</p><table class="numbers">${head(["Indicador", "Em um ano", "No ano", "12 meses", "12 meses, um ano antes"])}${body(bulletin.indicators.map(component))}</table></main>
<main class="second"><h2>Últimos dez anos</h2><p>O nível do PIB usa a série com ajuste sazonal.</p><div class="charts">${bulletin.charts.map(chartSvg).join("")}</div>
<h2 class="regions">Mês a mês</h2><p>IBC-Br no mês com ajuste sazonal. As outras colunas comparam com o mesmo mês do ano anterior, em %.</p><table class="numbers months">${head(["Mês", "IBC-Br no mês", "IBC-Br", "Indústria", "Comércio", "Serviços"])}${body(bulletin.months.map(r => [r.name, one(r.change), one(r.s24363), one(r.s21859), one(r.s1455), one(r.s23982)]))}</table></main>
<main class="second"><h2>Componentes do PIB no ${escape(bulletin.quarter)}</h2><p>Variação em %</p>${grouped("twelve", ["Componente", "Em um ano", "No ano", "4 trimestres", "4 trimestres, um ano antes"], component)}
<h2>Componentes por trimestre</h2><p>Variação sobre o mesmo trimestre do ano anterior, em %</p>${grouped("newest", ["Componente", ...five], r => [r.name, ...r.quarters.map(one)])}
<section class="notes">${activityNotes.map(n => `<p>${escape(n)}</p>`).join("")}</section></main>
<main class="second"><div class="pair states"><section><h2>Vendas do comércio</h2><p>Variação em %, até ${shops.date.slice(5, 7)}/${shops.date.slice(0, 4)}</p><table>${head(["Estado", "Em um ano", "No ano", "12 meses"])}${body([shops.brazil, ...shops.states].map(r => [r.name, one(r.before), one(r.year), one(r.twelve)]))}</table></section>
<section><h2>PIB dos estados em ${produced.year}</h2><p>Valores da época</p><table>${head(["Estado", "R$ bilhões", "Parte (%)"])}${body([produced.brazil, ...produced.states].map(r => [r.name, number(r.gdp / 1000, 1), number(r.share, 1)]))}</table></section></div>
<section class="notes"><p>Fontes: IBGE, Pesquisa Mensal de Comércio e Contas Regionais, e BCB/SGS ${activityCodes.join(", ")}. ${siteLink}</p></section></main>`);
}
