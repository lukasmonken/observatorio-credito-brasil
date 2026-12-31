// Peças comuns dos PDFs: gráficos, estilos, tabelas e a moldura dos boletins por tema. Roda no Node.
import { finite, monthNumber, number } from "./model.js";

export const site = "https://lukasmonken.github.io/observatorio-credito-brasil/";
export const escape = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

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

export const styles = font => `@font-face { font-family: Franklin; src: url(data:font/woff2;base64,${font}) format("woff2"); font-weight: 100 900; }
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
export const head = labels => `<thead><tr>${labels.map(l => `<th scope="col">${l}</th>`).join("")}</tr></thead>`;
export const row = ([first, ...cells], style = "") => `<tr${style && ` class="${style}"`}><th scope="row">${escape(first)}</th>${cells.map(c => `<td>${escape(c)}</td>`).join("")}</tr>`;

// Moldura dos boletins por tema, de quatro páginas.
export const themeStyles = `main h2 + p { margin: 0 0 2mm; color: #54627a; font-size: 8.5pt; } .facts { margin: 0 0 5mm; padding-left: 4.5mm; font-size: 10pt; } .facts li { margin: 0 0 1.2mm; } main > table { margin-bottom: 5mm; } main > h2:not(:first-child) { margin-top: 5mm; }
td:nth-child(3) { font-weight: 400; } .numbers td:nth-child(4), .debt td:nth-child(3), .accounts td:nth-child(3) { font-weight: 650; } .numbers :is(th, td):first-child, .debt :is(th, td):first-child, .accounts :is(th, td):first-child { width: 46%; }
.accounts :is(th, td) { padding: .92mm 0; } .accounts tbody th { padding-left: 4mm; } .accounts .top :is(th, td) { padding: 2mm 0 1mm; color: #1f4e96; font-weight: 650; border-bottom-color: #8291a8; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 0 10mm; margin-top: 6mm; } .pair :is(th, td) { font-size: 8.5pt; } .pair th:first-child { width: 58%; padding-right: 3mm; } .pair thead th { vertical-align: bottom; }
figcaption small { display: block; color: #54627a; font-weight: 400; } figcaption b { display: inline-block; width: 9px; height: 3px; margin: 0 4px 2px 0; } figcaption b:not(:first-child) { margin-left: 10px; }
.months :is(th, td) { padding: .95mm 0; } .numbers.months td:nth-child(4) { font-weight: 400; } .months td:nth-child(2) { font-weight: 650; } h2.regions { margin-top: 6mm; } .pair.regions { margin-top: 0; } .pair.regions th:first-child { width: 46%; }
.products .pair:first-child { margin-top: 0; } .products .pair + .pair { margin-top: 9mm; } .products .pair :is(th, td) { padding: 1.15mm 0; font-size: 9pt; } .products .pair th:first-child { width: 70%; } .groups :is(th, td):first-child { width: 40%; } .groups td:nth-child(3) { font-weight: 400; } .groups :is(td:nth-child(4), .top td) { font-weight: 650; }
.accounts:is(.twelve, .newest) td:nth-child(3) { font-weight: 400; } .twelve td:nth-child(4), .newest td:last-child { font-weight: 650; }
.pair.states { margin-top: 0; } .states h2 + p { margin: 0 0 2mm; color: #54627a; font-size: 8.5pt; } .states th:first-child { width: 46%; } .states :is(th, td) { padding: .95mm 0; } .states tbody tr:first-child :is(th, td) { font-weight: 650; }
.latest :is(th, td) { padding: .7mm 0; } .latest :is(th, td):first-child { width: 34%; } .latest td:nth-child(2) { font-weight: 650; } .places :is(th, td) { padding: .6mm 0; font-size: 8.5pt; } .places :is(th, td):first-child { width: 24%; } .places tbody tr:first-child :is(th, td) { font-weight: 650; }
.accounts.sectors { table-layout: fixed; } .accounts.sectors :is(th, td):first-child { width: 34%; } .sectors thead th { vertical-align: bottom; } :is(.sectors, .latest, .wages) :is(th, td):not(:first-child) { padding-left: 2.5mm; }
.wages th:first-child { width: 18%; } .wages td:last-child { font-weight: 650; }
.trade :is(th, td) { padding: .78mm 0; } .trade .total :is(th, td) { font-weight: 650; } .flows td:nth-child(2) { font-weight: 650; } .numbers.wide :is(th, td):first-child { width: 12%; } .wide :is(th, td) { padding: .68mm 0; }
.credit-first > table { margin-bottom: 3.5mm; } .credit-first .facts { margin-bottom: 3.5mm; font-size: 9.5pt; } .credit-first .facts li { margin-bottom: .7mm; } :is(.accounts.credit, .credit-months) :is(th, td) { padding-block: .5mm; } .accounts.credit .top :is(th, td) { padding: 1.4mm 0 .5mm; } .accounts.credit :is(th, td):first-child { width: 34%; } .accounts.credit td:nth-child(3) { font-weight: 400; } .accounts.credit td:nth-child(2) { font-weight: 650; } .accounts.credit.flat :is(th, td):first-child { width: 45%; padding-left: 0; } .credit-months { table-layout: fixed; } .credit-months:is(.numbers) :is(th, td):first-child { width: 14%; } .credit-months thead th { padding-left: 2mm; vertical-align: bottom; } .credit-months thead th:first-child { padding-left: 0; }
.pair.credit-totals { grid-template-columns: 2fr 3fr; gap: 0 7mm; margin-top: 3mm; } .credit-totals :is(th, td) { padding-block: .6mm; } .credit-totals table { table-layout: fixed; } .credit-totals th:first-child { width: 26%; padding-right: 0; white-space: nowrap; } .credit-totals section + section th:first-child { width: 16%; } .credit-totals th:last-child { width: 32%; } .credit-totals section + section th:last-child { width: 21%; } .pair:is(.credit-totals, .credit-places) thead th { padding-left: 1mm; } .pair:is(.credit-totals, .credit-places) thead th:first-child { padding-left: 0; } .credit-totals + .notes { margin: 2mm 0 0; } .credit-places section + section table { table-layout: fixed; } .credit-places section + section th:first-child { width: 48%; } .credit-places section + section th:last-child { width: 23%; } .credit-places section:first-child th:first-child { width: 36%; padding-right: 0; white-space: nowrap; }
.credit-places :is(tbody th, td) { padding-block: .75mm; } .credit-places h2:not(:first-child) { margin-top: 5mm; } .credit-places .credit-plain tbody tr:first-child :is(th, td) { font-weight: 400; }`;
export const themed = ({ name, title, source, asOf, font }, pages) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${name} · ${escape(title)} · Observatório Econômico do Brasil</title><style>
${styles(font)}
${themeStyles}
</style></head><body><header><p><strong>Observatório Econômico</strong> do Brasil</p><h1>${name} · ${escape(title)}</h1><p>${source} · Coleta: ${asOf.split("-").reverse().join("/")}</p></header>
${pages}</body></html>`;
export const factList = facts => `<h2>Em resumo</h2><ul class="facts">${facts.map(f => `<li>${escape(f)}</li>`).join("")}</ul>`;
export const siteLink = `<a href="${site}">${site.slice(8, -1)}</a>`;
