// Gera os PDFs do boletim depois do site: node src/bulletin-pdf.js. Roda no Node, fora do navegador do visitante.
import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { bulletinFile, bulletinNotes, buildBulletin, editions, indexRows } from "./bulletin-data.js";
import { bn, buildFiscal, fiscalEditions, fiscalFile, fiscalNotes, mainName, percent, signed } from "./fiscal-bulletin.js";
import { buildInflation, inflationEditions, inflationFile, inflationNotes } from "./inflation-bulletin.js";
import { finite, monthNumber, number } from "./model.js";

const site = "https://lukasmonken.github.io/observatorio-credito-brasil/";
const escape = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

const lineColors = ["#1f4e96", "#c2620a"];

export function chartSvg({ title, points: single, lines, target, marker, digits: decimals = 2 }) {
  const series = lines || [{ points: single }], points = series[0].points;
  const width = 340, height = 150, left = 34, right = 46, top = 8, bottom = 20;
  const known = series.flatMap(s => s.points).filter(p => finite(p.value)), first = monthNumber(points[0].date), span = monthNumber(points.at(-1).date) - first;
  if (!known.length) return "";
  const band = target && points.at(-1).date >= target.start ? target : null;
  const values = known.map(p => p.value).concat(band ? [band.low, band.high] : []);
  const min = Math.min(...values), max = Math.max(...values), range = max - min || Math.abs(max) || 1;
  const power = 10 ** Math.floor(Math.log10(range / 3)), step = [1, 2, 5, 10].map(n => n * power).find(n => range / n <= 4);
  const low = Math.floor(min / step) * step, high = Math.max(Math.ceil(max / step) * step, low + step);
  const x = date => left + (monthNumber(date) - first) / span * (width - left - right);
  const y = value => top + (high - value) / (high - low) * (height - top - bottom);
  const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9)), ticks = [];
  for (let i = 0; low + i * step <= high + step / 1e6; i++) ticks.push(low + i * step);
  const drawn = series.map((s, k) => {
    let line = "", pen = false;
    for (const p of s.points) {
      if (finite(p.value)) line += (pen ? "L" : "M") + x(p.date).toFixed(1) + " " + y(p.value).toFixed(1);
      pen = finite(p.value);
    }
    const last = s.points.findLast(p => finite(p.value));
    return last && { name: s.name, color: lineColors[k], line, last, label: y(last.value) };
  }).filter(Boolean);
  // Dois valores finais próximos se afastam para não se sobrepor.
  if (drawn.length === 2) {
    const [a, b] = drawn[0].label <= drawn[1].label ? drawn : [drawn[1], drawn[0]], short = 11 - (b.label - a.label);
    if (short > 0) { a.label -= short / 2; b.label += short / 2; }
  }
  const years = points.filter(p => p.date.slice(5, 7) === "01" && (points.length <= 73 || Number(p.date.slice(0, 4)) % 2 === 0));
  const spoken = drawn.map(d => (d.name ? d.name + " " : "") + number(d.last.value, decimals) + " em " + d.last.date.slice(5, 7) + "/" + d.last.date.slice(0, 4)).join(", ");
  const since = band && (points[0].date > band.start ? points[0].date : band.start);
  return `<figure><figcaption>${escape(title)}${lines ? `<small>${drawn.map(d => `<b style="background:${d.color}"></b>${escape(d.name)}`).join("")}</small>` : ""}</figcaption><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escape(title + ": " + spoken)}">` +
    (band ? `<rect x="${x(since)}" y="${y(band.high)}" width="${x(points.at(-1).date) - x(since)}" height="${y(band.low) - y(band.high)}" fill="#d5e2f5"/>` : "") +
    ticks.map(t => `<line x1="${left}" x2="${width - right}" y1="${y(t)}" y2="${y(t)}" stroke="#e1e7ef" stroke-width=".7"/><text x="${left - 6}" y="${y(t) + 3}" text-anchor="end">${number(t, digits)}</text>`).join("") +
    years.map(p => `<text x="${x(p.date)}" y="${height - 5}" text-anchor="middle">${p.date.slice(0, 4)}</text>`).join("") +
    (marker && marker.date > points[0].date && marker.date < points.at(-1).date ? `<line x1="${x(marker.date)}" x2="${x(marker.date)}" y1="${top}" y2="${height - bottom}" stroke="#a15b08" stroke-dasharray="4 3"/>` : "") +
    (low < 0 && high > 0 ? `<line x1="${left}" x2="${width - right}" y1="${y(0)}" y2="${y(0)}" stroke="#8291a8" stroke-width=".8"/>` : "") +
    drawn.map(({ color, line, last, label }) => `<path d="${line}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round"/><circle cx="${x(last.date)}" cy="${y(last.value)}" r="2.4" fill="${color}"/>` +
      `<text class="last" x="${x(last.date) + 6}" y="${label + 3.5}">${number(last.value, decimals)}</text>`).join("") + "</svg></figure>";
}

const styles = font => `@font-face { font-family: Franklin; src: url(data:font/woff2;base64,${font}) format("woff2"); font-weight: 100 900; }
@page { size: A4; margin: 0 0 14mm; }
* { box-sizing: border-box; } body { margin: 0; color: #10233f; font: 9.5pt/1.35 Franklin, Arial, sans-serif; -webkit-print-color-adjust: exact; }
header { padding: 9mm 15mm 7mm; background: #0b1f3f; color: #fff; } header p { margin: 0; font-size: 9.5pt; } header strong { font-weight: 650; }
h1 { margin: 2mm 0 0; font-size: 20pt; font-weight: 650; line-height: 1.15; } main { padding: 5mm 15mm 0; }
h2 { margin: 0 0 2mm; font-size: 12.5pt; font-weight: 650; } table { width: 100%; border-collapse: collapse; } thead th { border-bottom: 1px solid #10233f; color: #54627a; font-size: 8pt; font-weight: 600; }
th, td { padding: 1.22mm 0; text-align: right; font-variant-numeric: tabular-nums; border-bottom: .5px solid #d5dce8; } th:first-child { text-align: left; font-weight: 400; } td:nth-child(3) { font-weight: 650; }
tbody.group tr:first-child th { padding-top: 2.6mm; color: #1f4e96; font-weight: 650; border-bottom-color: #8291a8; }
.numbers :is(th, td):first-child { width: 42%; } .second { break-before: page; padding-top: 12mm; }
.charts { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm 8mm; } figure { margin: 0; break-inside: avoid; } figcaption { font-weight: 650; } svg { display: block; width: 100%; font-size: 8.5px; } svg text { fill: #54627a; } svg .last { fill: #10233f; font-size: 10px; font-weight: 650; }
.prices { margin-top: 5mm; break-inside: avoid; } .prices td:nth-child(3) { font-weight: 400; } .prices td:nth-child(2) { font-weight: 650; }
.notes { margin-top: 4mm; color: #54627a; font-size: 8pt; } .notes p { margin: 0 0 1mm; } a { color: #1f4e96; }`;
const head = labels => `<thead><tr>${labels.map(l => `<th scope="col">${l}</th>`).join("")}</tr></thead>`;
const row = ([first, ...cells], style = "") => `<tr${style && ` class="${style}"`}><th scope="row">${escape(first)}</th>${cells.map(c => `<td>${escape(c)}</td>`).join("")}</tr>`;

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

// Moldura dos boletins por tema, de quatro páginas.
const themeStyles = `main h2 + p { margin: 0 0 2mm; color: #54627a; font-size: 8.5pt; } .facts { margin: 0 0 5mm; padding-left: 4.5mm; font-size: 10pt; } .facts li { margin: 0 0 1.2mm; } main > table { margin-bottom: 5mm; } main > h2:not(:first-child) { margin-top: 5mm; }
td:nth-child(3) { font-weight: 400; } .numbers td:nth-child(4), .debt td:nth-child(3), .accounts td:nth-child(3) { font-weight: 650; } .numbers :is(th, td):first-child, .debt :is(th, td):first-child, .accounts :is(th, td):first-child { width: 46%; }
.accounts :is(th, td) { padding: .92mm 0; } .accounts tbody th { padding-left: 4mm; } .accounts .top :is(th, td) { padding: 2mm 0 1mm; color: #1f4e96; font-weight: 650; border-bottom-color: #8291a8; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 0 10mm; margin-top: 6mm; } .pair :is(th, td) { font-size: 8.5pt; } .pair th:first-child { width: 58%; padding-right: 3mm; } .pair thead th { vertical-align: bottom; }
figcaption small { display: block; color: #54627a; font-weight: 400; } figcaption b { display: inline-block; width: 9px; height: 3px; margin: 0 4px 2px 0; } figcaption b:not(:first-child) { margin-left: 10px; }
.months :is(th, td) { padding: .95mm 0; } .numbers.months td:nth-child(4) { font-weight: 400; } .months td:nth-child(2) { font-weight: 650; } h2.regions { margin-top: 6mm; } .pair.regions { margin-top: 0; } .pair.regions th:first-child { width: 46%; }
.products .pair:first-child { margin-top: 0; } .products .pair + .pair { margin-top: 9mm; } .products .pair :is(th, td) { padding: 1.15mm 0; font-size: 9pt; } .products .pair th:first-child { width: 70%; } .groups :is(th, td):first-child { width: 40%; } .groups td:nth-child(3) { font-weight: 400; } .groups :is(td:nth-child(4), .top td) { font-weight: 650; }`;
const themed = ({ name, title, source, asOf, font }, pages) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${name} · ${escape(title)} · Observatório Econômico do Brasil</title><style>
${styles(font)}
${themeStyles}
</style></head><body><header><p><strong>Observatório Econômico</strong> do Brasil</p><h1>${name} · ${escape(title)}</h1><p>${source} · Coleta: ${asOf.split("-").reverse().join("/")}</p></header>
${pages}</body></html>`;
const factList = facts => `<h2>Em resumo</h2><ul class="facts">${facts.map(f => `<li>${escape(f)}</li>`).join("")}</ul>`;
const siteLink = `<a href="${site}">${site.slice(8, -1)}</a>`;

export function fiscalHtml(bulletin, { asOf, font }) {
  const block = list => `<table class="accounts">${head(["Conta", "No mês", "12 meses", "Parte (%)", "Em um ano (%)"])}${list.map(b => `<tbody>${row([b.name, bn(b.month), bn(b.twelve), number(b.share, 1), percent(b.change)], "top")}` +
    `${b.rows.map(r => row([r.name, bn(r.month), bn(r.twelve), number(r.share, 1), percent(r.change)])).join("")}</tbody>`).join("")}</table>`;
  const changed = (title, list) => `<section><h2>${title}</h2><table>${head(["Conta", "12 meses", "Diferença"])}<tbody>${list.map(r => row([r.name, bn(r.twelve), signed(r.difference / 1000, 2)])).join("")}</tbody></table></section>`;
  return themed({ name: "Contas públicas", title: bulletin.title, source: "Dados do Tesouro Nacional e do Banco Central", asOf, font }, `<main>${factList(bulletin.facts)}
<h2>Receitas, despesas e resultado do governo federal</h2><p>R$ bilhões, em reais de ${bulletin.prices}</p><table class="numbers">${head(["Conta", "No mês", "No ano", "12 meses", "Um ano antes"])}<tbody>${bulletin.main.map(r => row([mainName(r), bn(r.month), bn(r.year), bn(r.twelve), bn(r.before)])).join("")}</tbody></table>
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
<h2>Índices de preços</h2><p>Variação em %</p><table class="numbers">${head(["Índice", "No mês", "No ano", "12 meses", "Um ano antes"])}<tbody>${bulletin.prices.map(r => row([r.name, two(r.month), two(r.year), two(r.twelve), two(r.before)])).join("")}</tbody></table>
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
    // O boletim de contas públicas segue os meses publicados pelo Tesouro.
    const detail = config.extensions?.public_accounts, accounts = detail && JSON.parse(await readFile(path.join(root, "generated", detail.file), "utf8"));
    // O de inflação segue os meses com o IPCA detalhado do IBGE.
    const prices = data.inflation_files?.["7060"], detailed = prices && JSON.parse(await readFile(path.join(root, "generated", prices.file), "utf8"));
    const documents = [...months.map(edition => [bulletinFile(edition), () => bulletinHtml(buildBulletin(index, edition), { names, asOf, font })]),
      ...(detailed ? inflationEditions(data.rows, detailed) : []).map(edition => [inflationFile(edition), () => inflationHtml(buildInflation(index, detailed, edition), { asOf: detailed.created_at.slice(0, 10), font })]),
      ...(accounts ? fiscalEditions(accounts) : []).map(edition => [fiscalFile(edition), () => fiscalHtml(buildFiscal(accounts, index, edition), { asOf: accounts.collected_at.slice(0, 10), font })])];
    for (const [file, html] of documents) {
      await page.setContent(html());
      await page.evaluate(() => document.fonts.ready);
      const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true, displayHeaderFooter: true, headerTemplate: "<span></span>",
        footerTemplate: '<div style="width:100%;padding:0 15mm;font:7.5pt Arial;color:#54627a;text-align:right">Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>' });
      await writeFile(path.join(root, "dist", file), pdf);
      count++;
    }
  } finally { await browser.close(); }
  console.log(`Boletins gerados: ${count}, de ${months.at(-1).slice(0, 7)} a ${months[0].slice(0, 7)}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await generate();
