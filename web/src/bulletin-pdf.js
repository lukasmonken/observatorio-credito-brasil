// Gera os PDFs do boletim depois do site: node src/bulletin-pdf.js. Roda no Node, fora do navegador do visitante.
import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { bulletinFile, bulletinNotes, buildBulletin, editions, indexRows } from "./bulletin-data.js";
import { finite, monthNumber, number } from "./model.js";

const site = "https://lukasmonken.github.io/observatorio-credito-brasil/";
const escape = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export function chartSvg({ title, points, target, marker }) {
  const width = 340, height = 150, left = 34, right = 46, top = 8, bottom = 20;
  const known = points.filter(p => finite(p.value)), first = monthNumber(points[0].date), span = monthNumber(points.at(-1).date) - first;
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
  let line = "", pen = false;
  for (const p of points) {
    if (finite(p.value)) line += (pen ? "L" : "M") + x(p.date).toFixed(1) + " " + y(p.value).toFixed(1);
    pen = finite(p.value);
  }
  const last = known.at(-1), years = points.filter(p => p.date.slice(5, 7) === "01");
  const since = band && (points[0].date > band.start ? points[0].date : band.start);
  return `<figure><figcaption>${escape(title)}</figcaption><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escape(title + ": " + number(last.value) + " em " + last.date.slice(5, 7) + "/" + last.date.slice(0, 4))}">` +
    (band ? `<rect x="${x(since)}" y="${y(band.high)}" width="${x(points.at(-1).date) - x(since)}" height="${y(band.low) - y(band.high)}" fill="#d5e2f5"/>` : "") +
    ticks.map(t => `<line x1="${left}" x2="${width - right}" y1="${y(t)}" y2="${y(t)}" stroke="#e1e7ef" stroke-width=".7"/><text x="${left - 6}" y="${y(t) + 3}" text-anchor="end">${number(t, digits)}</text>`).join("") +
    years.map(p => `<text x="${x(p.date)}" y="${height - 5}" text-anchor="middle">${p.date.slice(0, 4)}</text>`).join("") +
    (marker && marker.date > points[0].date && marker.date < points.at(-1).date ? `<line x1="${x(marker.date)}" x2="${x(marker.date)}" y1="${top}" y2="${height - bottom}" stroke="#a15b08" stroke-dasharray="4 3"/>` : "") +
    `<path d="${line}" fill="none" stroke="#1f4e96" stroke-width="1.6" stroke-linejoin="round"/><circle cx="${x(last.date)}" cy="${y(last.value)}" r="2.4" fill="#1f4e96"/>` +
    `<text class="last" x="${x(last.date) + 6}" y="${y(last.value) + 3.5}">${number(last.value)}</text></svg></figure>`;
}

export function bulletinHtml(bulletin, { names, asOf, font }) {
  const date = asOf.split("-").reverse().join("/");
  const head = labels => `<thead><tr>${labels.map(l => `<th scope="col">${l}</th>`).join("")}</tr></thead>`;
  const row = ([first, ...cells]) => `<tr><th scope="row">${escape(first)}</th>${cells.map(c => `<td>${escape(c)}</td>`).join("")}</tr>`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Boletim mensal · ${escape(bulletin.title)} · Observatório Econômico do Brasil</title><style>
@font-face { font-family: Franklin; src: url(data:font/woff2;base64,${font}) format("woff2"); font-weight: 100 900; }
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
.notes { margin-top: 4mm; color: #54627a; font-size: 8pt; } .notes p { margin: 0 0 1mm; } a { color: #1f4e96; }
</style></head><body><header><p><strong>Observatório Econômico</strong> do Brasil</p><h1>Boletim mensal · ${escape(bulletin.title)}</h1><p>Dados do Banco Central e do IBGE · Coleta: ${date}</p></header>
<main><h2>Principais números</h2><table class="numbers">${head(["Indicador", "Referência", "Último", "Anterior", "Um ano antes"])}
${bulletin.groups.map(g => `<tbody class="group"><tr><th colspan="5" scope="rowgroup">${escape(g.name)}</th></tr>${g.rows.map(r => row([r.label, r.reference, r.value, r.previous, r.year])).join("")}</tbody>`).join("")}</table></main>
<main class="second"><h2>Últimos cinco anos</h2><div class="charts">${bulletin.charts.map(chartSvg).join("")}</div>
<section class="prices"><h2>Inflação por grupo do IPCA</h2><table>${head(["Grupo", "No mês", "Em 12 meses"])}<tbody>${bulletin.inflation.map(r => row([names.get(r.code), r.month, r.annual])).join("")}</tbody></table></section>
<section class="notes">${bulletinNotes.map(n => `<p>${escape(n)}</p>`).join("")}<p>No gráfico do IPCA, a faixa mostra a meta contínua de 3%, com intervalo de 1,5% a 4,5%. No da inadimplência, a linha tracejada marca a mudança contábil.</p>
<p>Fontes: BCB/SGS ${[...new Set(bulletin.groups.flatMap(g => g.rows.map(r => r.code)))].sort((a, b) => a - b).join(", ")}. <a href="${site}">${site.slice(8, -1)}</a></p></section></main></body></html>`;
}

async function generate() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const config = JSON.parse(await readFile(path.join(root, "generated/site.json"), "utf8"));
  const data = JSON.parse(await readFile(path.join(root, "generated", config.data), "utf8"));
  const font = (await readFile(path.join(root, "node_modules/@fontsource-variable/libre-franklin/files/libre-franklin-latin-wght-normal.woff2"))).toString("base64");
  const index = indexRows(data.rows), names = new Map(data.catalog.map(s => [s.code, s.name.replace(/^IPCA · /, "")]));
  const months = editions(data.rows), asOf = data.manifest.as_of.slice(0, 10);
  await mkdir(path.join(root, "dist/boletim"), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const page = await browser.newPage();
    for (const edition of months) {
      await page.setContent(bulletinHtml(buildBulletin(index, edition), { names, asOf, font }));
      await page.evaluate(() => document.fonts.ready);
      const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true, displayHeaderFooter: true, headerTemplate: "<span></span>",
        footerTemplate: '<div style="width:100%;padding:0 15mm;font:7.5pt Arial;color:#54627a;text-align:right">Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>' });
      await writeFile(path.join(root, "dist", bulletinFile(edition)), pdf);
    }
  } finally { await browser.close(); }
  console.log(`Boletins gerados: ${months.length}, de ${months.at(-1).slice(0, 7)} a ${months[0].slice(0, 7)}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await generate();
