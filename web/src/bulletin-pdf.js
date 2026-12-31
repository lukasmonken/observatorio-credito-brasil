// Gera os PDFs do boletim depois do site: node src/bulletin-pdf.js. Roda no Node, fora do navegador do visitante.
import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { activityEditions, activityFile, buildActivity } from "./activity-bulletin.js";
import { activityHtml } from "./activity-pdf.js";
import { bulletinFile, bulletinNotes, buildBulletin, completeFile, editions, indexRows, monthName } from "./bulletin-data.js";
import { chartSvg, escape, factList, head, row, site, siteLink, styles, themed } from "./bulletin-layout.js";
import { buildExternal, externalEditions, externalFile } from "./external-bulletin.js";
import { externalHtml } from "./external-pdf.js";
import { completeHtml, frontPages, themeEdition, themePages } from "./complete-pdf.js";
import { buildCredit, creditEditions, creditFile } from "./credit-bulletin.js";
import { creditHtml } from "./credit-pdf.js";
import { bn, buildFiscal, fiscalEditions, fiscalFile, fiscalNotes, mainName, percent, signed } from "./fiscal-bulletin.js";
import { buildInflation, inflationEditions, inflationFile, inflationNotes } from "./inflation-bulletin.js";
import { buildLabor, laborEditions, laborFile } from "./labor-bulletin.js";
import { laborHtml } from "./labor-pdf.js";
import { finite, number } from "./model.js";
export { chartSvg };

export function bulletinHtml(bulletin, { names, asOf, font }) {
  const date = asOf.split("-").reverse().join("/");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Boletim mensal · ${escape(bulletin.title)} · Observatório Econômico do Brasil</title><style>
${styles(font)}
</style></head><body><header><p><strong>Observatório Econômico</strong> do Brasil</p><h1>Boletim mensal · ${escape(bulletin.title)}</h1><p>Dados do Banco Central e do IBGE · Coleta: ${date}</p></header>
<main><h2>Principais números</h2><table class="numbers">${head(["Indicador", "Referência", "Último", "Anterior", "Um ano antes"])}
${bulletin.groups.map(g => `<tbody class="group"><tr><th colspan="5" scope="rowgroup">${escape(g.name)}</th></tr>${g.rows.map(r => row([r.label, r.reference, r.value, r.previous, r.year])).join("")}</tbody>`).join("")}</table></main>
<main class="second"><h2>Últimos cinco anos</h2><div class="charts">${bulletin.charts.map(chartSvg).join("")}</div>
<section class="prices"><h2>Inflação por grupo do IPCA</h2><table>${head(["Grupo", "No mês", "Em 12 meses"])}<tbody>${bulletin.inflation.map(r => row([names.get(r.code), r.month, r.annual])).join("")}</tbody></table></section>
<section class="notes">${bulletinNotes.map(n => `<p>${escape(n)}</p>`).join("")}<p>No gráfico do IPCA, a faixa mostra a meta contínua de 3%, com intervalo de 1,5% a 4,5%. No da inadimplência, a linha tracejada marca a mudança contábil.</p>
<p>Fontes: BCB/SGS ${[...new Set(bulletin.groups.flatMap(g => g.rows.map(r => r.code)))].sort((a, b) => a - b).join(", ")}. <a href="${site}">${site.slice(8, -1)}</a></p></section></main></body></html>`;
}

export function fiscalHtml(bulletin, { asOf, font }) {
  const block = list => `<table class="accounts">${head(["Conta", "No mês", "12 meses", "Parte (%)", "Em um ano (%)"])}${list.map(b => `<tbody>${row([b.name, bn(b.month), bn(b.twelve), number(b.share, 1), percent(b.change)], "top")}` +
    `${b.rows.map(r => row([r.name, bn(r.month), bn(r.twelve), number(r.share, 1), percent(r.change)])).join("")}</tbody>`).join("")}</table>`;
  const changed = (title, list) => `<section><h2>${title}</h2><table>${head(["Conta", "12 meses", "Diferença"])}<tbody>${list.map(r => row([r.name, bn(r.twelve), signed(r.difference / 1000, 2)])).join("")}</tbody></table></section>`;
  return themed({ name: "Contas públicas", title: bulletin.title, source: "Dados do Tesouro Nacional e do Banco Central", asOf, font }, `<main>${factList(bulletin.facts)}
<h2>Receitas, despesas e resultado do governo federal</h2><p>R$ bilhões, em reais de ${bulletin.prices}</p><table class="numbers">${head(["Conta", "No mês", "No ano", "12 meses", "12 meses, um ano antes"])}<tbody>${bulletin.main.map(r => row([mainName(r), bn(r.month), bn(r.year), bn(r.twelve), bn(r.before)])).join("")}</tbody></table>
<h2>Dívida e déficit do setor público</h2><p>% do PIB</p><table class="debt">${head(["Indicador", "Referência", "Último", "Mês anterior", "Um ano antes"])}<tbody>${bulletin.debt.map(r => row([r.name, r.reference, r.value, r.previous, r.year])).join("")}</tbody></table></main>
<main class="second"><h2>Últimos dez anos</h2><p>Valores em reais de ${bulletin.prices}</p><div class="charts">${bulletin.charts.map(chartSvg).join("")}</div>
<div class="pair">${changed("Receitas que mais mudaram em um ano", bulletin.movers.revenue)}${changed("Despesas que mais mudaram em um ano", bulletin.movers.expense)}</div><p class="notes">R$ bilhões, em reais de ${bulletin.prices}. Compara os últimos 12 meses com os 12 anteriores.</p></main>
<main class="second"><h2>De onde vem o dinheiro</h2><p>R$ bilhões, em reais de ${bulletin.prices}. A parte é sobre a receita total em 12 meses. A variação já desconta a inflação.</p>${block(bulletin.revenue)}
<section class="notes">${fiscalNotes(bulletin).map(n => `<p>${escape(n)}</p>`).join("")}</section></main>
<main class="second"><h2>Para onde vai o dinheiro</h2><p>R$ bilhões, em reais de ${bulletin.prices}. A parte é sobre a despesa total em 12 meses. A variação já desconta a inflação.</p>${block(bulletin.expense)}
<section class="notes"><p>Fontes: Tesouro Nacional, Resultado do Tesouro Nacional, e BCB/SGS ${bulletin.debt.map(d => d.code).sort((a, b) => a - b).join(", ")}. ${siteLink}</p></section></main>`);
}

export function inflationHtml(bulletin, { asOf, font }) {
  const two = v => finite(v) ? number(v) : "—", { monthly, annual, points } = bulletin.products;
  const list = (title, label, rows, value) => `<section><h2>${title}</h2><table>${head(["Item", label])}<tbody>${rows.map(r => row([r.name, signed(value(r), 2)])).join("")}</tbody></table></section>`;
  const pair = (up, down, label, { up: high, down: low }, value) => `<div class="pair">${list(up, label, high, value)}${list(down, label, low, value)}</div>`;
  const half = Math.ceil(bulletin.regions.length / 2), place = rows => `<table>${head(["Região", "No mês", "No ano", "12 meses"])}<tbody>${rows.map(r => row([r.name, two(r.month), two(r.year), two(r.twelve)])).join("")}</tbody></table>`;
  const cells = r => [r.name, two(r.month), two(r.year), two(r.twelve), number(r.weight, 1), signed(r.points, 2)];
  return themed({ name: "Inflação", title: bulletin.title, source: "Dados do IBGE, da FGV e do Banco Central", asOf, font }, `<main>${factList(bulletin.facts)}
<h2>Índices de preços</h2><p>Variação em %</p><table class="numbers">${head(["Índice", "No mês", "No ano", "12 meses", "12 meses, um ano antes"])}<tbody>${bulletin.prices.map(r => row([r.name, two(r.month), two(r.year), two(r.twelve), two(r.before)])).join("")}</tbody></table>
<h2>Mês a mês</h2><p>Variação em %</p><table class="numbers months">${head(["Mês", "IPCA no mês", "IPCA em 12 meses", "INPC no mês", "IGP-M no mês"])}<tbody>${bulletin.months.map(r => row([r.name, two(r.ipca), two(r.twelve), two(r.inpc), two(r.igpm)])).join("")}</tbody></table></main>
<main class="second"><h2>Últimos dez anos</h2><p>No gráfico do IPCA, a faixa mostra o intervalo da meta contínua, de 1,5% a 4,5%, desde 2025.</p><div class="charts">${bulletin.charts.map(chartSvg).join("")}</div>
<h2 class="regions">IPCA por região</h2><p>Variação em %, da maior para a menor em 12 meses</p><div class="pair regions">${place(bulletin.regions.slice(0, half))}${place(bulletin.regions.slice(half))}</div></main>
<main class="second products">${pair("Maiores altas no mês", "Maiores quedas no mês", "No mês (%)", monthly, r => r.change)}
${pair("Maiores altas em 12 meses", "Maiores quedas em 12 meses", "Em 12 meses (%)", annual, r => r.change)}
${pair("O que mais puxou para cima", "O que mais puxou para baixo", "Pontos no mês", points, r => r.points)}</main>
<main class="second"><h2>Grupos do IPCA</h2><p>Variação e peso em %. A contribuição é ao IPCA do mês, em pontos percentuais.</p><table class="accounts groups">${head(["Grupo", "No mês", "No ano", "12 meses", "Peso", "Contribuição"])}${bulletin.groups.map(g => `<tbody>${row(cells(g), "top")}${g.parts.map(p => row(cells(p))).join("")}</tbody>`).join("")}<tbody>${row(cells({ ...bulletin.general, name: "IPCA" }), "top")}</tbody></table>
<section class="notes">${inflationNotes.map(n => `<p>${escape(n)}</p>`).join("")}<p>As fontes revisam alguns índices, e as edições são refeitas a cada atualização.</p>
<p>Fontes: IBGE/SIDRA 7060 e BCB/SGS ${bulletin.prices.map(p => p.code).concat(1635, 1636, 1639, 1641).sort((a, b) => a - b).join(", ")}. ${siteLink}</p></section></main>`);
}

// PDF longo divide as páginas em blocos. O maior número é o total.
export const pageCount = pdf => Math.max(...[...Buffer.from(pdf).toString("latin1").matchAll(/\/Type \/Pages\s*\/Count (\d+)/g)].map(m => Number(m[1])));

// Um texto mais longo poderia passar da última página. Nesse caso, a impressão encolhe um pouco até caber. Se nem assim couber, a publicação para.
export async function printPdf(page, html, pages, file = "PDF") {
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  let count;
  for (const scale of [1, 0.96, 0.92, 0.88, 0.84]) {
    const pdf = await page.pdf({ scale, preferCSSPageSize: true, printBackground: true, tagged: true, displayHeaderFooter: true, headerTemplate: "<span></span>",
      footerTemplate: '<div style="width:100%;padding:0 15mm;font:7.5pt Arial;color:#54627a;text-align:right">Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>' });
    count = pageCount(pdf);
    if (count <= pages) return pdf;
  }
  throw new Error(`${file} ficou com ${count} páginas, e o limite é ${pages}`);
}

async function generate() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const config = JSON.parse(await readFile(path.join(root, "generated/site.json"), "utf8"));
  const data = JSON.parse(await readFile(path.join(root, "generated", config.data), "utf8"));
  const font = (await readFile(path.join(root, "node_modules/@fontsource-variable/libre-franklin/files/libre-franklin-latin-wght-normal.woff2"))).toString("base64");
  const index = indexRows(data.rows), names = new Map(data.catalog.map(s => [s.code, s.name.replace(/^IPCA · /, "")]));
  const months = editions(data.rows), asOf = data.manifest.as_of.slice(0, 10);
  await mkdir(path.join(root, "dist/boletim"), { recursive: true });
  let count = 0;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const page = await browser.newPage();
    // Cada boletim por tema segue os meses da própria fonte. Sem a base, só ele fica de fora.
    const load = id => config.extensions?.[id] && readFile(path.join(root, "generated", config.extensions[id].file), "utf8").then(JSON.parse);
    const [accounts, retail, states, jobs, informality, wages, minimum, comex, rates, detail, places, sectors] = await Promise.all(["public_accounts", "state_retail", "state_gdp", "jobs", "informality", "state_income", "minimum_wage", "comex", "exchange_rates", "credit_detail", "credit_states", "sector_credit"].map(load));
    const prices = data.inflation_files?.["7060"], detailed = prices && JSON.parse(await readFile(path.join(root, "generated", prices.file), "utf8"));
    // Na ordem das abas. O mesmo conteúdo serve para o PDF do tema e para o capítulo do boletim completo.
    const themes = [
      detailed && ["Inflação", inflationEditions(data.rows, detailed), inflationFile, inflationHtml, m => buildInflation(index, detailed, m), detailed.created_at.slice(0, 10)],
      retail && states && ["PIB e atividade", activityEditions(data.rows), activityFile, activityHtml, m => buildActivity(index, { retail, states }, m)],
      detail && places && sectors && ["Juros e crédito", creditEditions(data.rows), creditFile, creditHtml, m => buildCredit(index, { detail, states: places, sectors }, m)],
      jobs && informality && wages && minimum && ["Trabalho e renda", laborEditions(data.rows), laborFile, laborHtml, m => buildLabor(index, { jobs, informality, wages, minimum, regional: data.regional_labor || [] }, m)],
      comex && rates && ["Setor externo", externalEditions(data.rows), externalFile, externalHtml, m => buildExternal(index, { comex, rates }, m)],
      accounts && ["Contas públicas", fiscalEditions(accounts), fiscalFile, fiscalHtml, m => buildFiscal(accounts, index, m), accounts.collected_at.slice(0, 10)],
    ].filter(Boolean).map(([name, list, file, html, build, collected = asOf]) => ({ name, list, file, content: m => { const bulletin = build(m); return { name, edition: m, facts: bulletin.facts, html: html(bulletin, { asOf: collected, font }) }; } }));
    const print = async (file, html, pages) => { await writeFile(path.join(root, "dist", file), await printPdf(page, html, pages, file)); count++; };
    for (const month of months) await print(bulletinFile(month), bulletinHtml(buildBulletin(index, month), { names, asOf, font }), 2);
    for (const theme of themes) for (const month of theme.list) await print(theme.file(month), theme.content(month).html, themePages);
    for (const month of months) {
      const chapters = themes.filter(t => t.list.length).map(t => t.content(themeEdition(t.list, month)));
      if (chapters.length) await print(completeFile(month), completeHtml(chapters, { edition: month, title: monthName(month), asOf, font }), frontPages + themePages * chapters.length);
    }
  } finally { await browser.close(); }
  console.log(`Boletins gerados: ${count}, de ${months.at(-1).slice(0, 7)} a ${months[0].slice(0, 7)}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await generate();
