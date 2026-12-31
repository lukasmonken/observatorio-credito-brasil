// PDF do boletim completo: capa, sumário e todos os boletins por tema em sequência.
import { escape, siteLink, styles, themeStyles } from "./bulletin-layout.js";

export const themePages = 4, frontPages = 2;
const month = date => date.slice(5, 7) + "/" + date.slice(0, 4);
const bodyOf = html => html.slice(html.indexOf("<body>") + 6, html.lastIndexOf("</body>"));

// Cada tema entra com a edição do mês. Se a fonte ainda não publicou o mês, entra a última anterior.
export const themeEdition = (editions, edition) => editions.length ? editions.find(m => m <= edition) ?? edition : null;

// `edition` é o mês da capa. `chapters`: nome do tema, mês da edição, primeiras frases do resumo e o documento de quatro páginas.
export function completeHtml(chapters, { edition, title, asOf, font }) {
  const older = chapters.filter(c => c.edition < edition).length;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Boletim completo · ${escape(title)} · Observatório Econômico do Brasil</title><style>
${styles(font)}
${themeStyles}
.cover { height: 282mm; padding: 100mm 15mm 0; background: #0b1f3f; color: #fff; } .cover p { margin: 0; font-size: 13pt; } .cover h1 { margin: 6mm 0 4mm; font-size: 38pt; } .cover ul { margin: 34mm 0 0; padding: 5mm 0 0; border-top: .5px solid #8291a8; list-style: none; columns: 2; font-size: 11pt; } .cover li { padding: 1.4mm 0; }
.contents, .chapter { break-before: page; } .contents { padding-top: 12mm; } .contents h1 { margin: 0 0 5mm; }
.contents section { display: grid; grid-template-columns: 1fr auto; gap: 1mm 8mm; padding: 3mm 0; border-top: .5px solid #8291a8; break-inside: avoid; } .contents h2 { margin: 0; } .contents a { color: inherit; text-decoration: none; } .contents b { font-size: 12.5pt; } .contents h2 small { margin-left: 2mm; color: #54627a; font-size: 9pt; font-weight: 400; }
.contents section p { grid-column: 1; margin: 0; font-size: 9.5pt; } .contents .notes { padding-top: 3mm; border-top: .5px solid #8291a8; }
</style></head><body><div class="cover"><p><strong>Observatório Econômico</strong> do Brasil</p><h1>Boletim completo</h1><p>${escape(title[0].toUpperCase() + title.slice(1))}</p><ul>${chapters.map(c => `<li>${escape(c.name)}</li>`).join("")}</ul></div>
<main class="contents"><h1>Sumário</h1>${chapters.map((c, i) => `<section><h2><a href="#tema-${i + 1}">${escape(c.name)}</a><small>${month(c.edition)}</small></h2><b><a href="#tema-${i + 1}">${frontPages + 1 + i * themePages}</a></b>${c.facts.slice(0, 2).map(f => `<p>${escape(f)}</p>`).join("")}</section>`).join("")}
<div class="notes"><p>Ao lado de cada tema está o mês da edição.${older ? ` ${older < chapters.length ? "Alguns" : "Os"} temas vão até um mês anterior ao da capa, porque a fonte publica depois.` : ""} As fontes e as notas de cada tema estão no fim dele.</p><p>Coleta: ${asOf.split("-").reverse().join("/")}. ${siteLink}</p></div></main>
${chapters.map((c, i) => `<div class="chapter" id="tema-${i + 1}">${bodyOf(c.html)}</div>`).join("\n")}</body></html>`;
}
