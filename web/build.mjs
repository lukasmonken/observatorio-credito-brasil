import { build } from "esbuild";
import { createHash } from "node:crypto";
import { overviewRows, panoramaValue } from "./src/panorama.js";
import { readFile, writeFile, mkdir, rm, copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, "dist");
const config = JSON.parse(
  await readFile(path.join(root, "generated/site.json"), "utf8"),
);
if (!/^data-[a-f0-9]{16}\.json$/.test(config.data))
  throw new Error("Nome de dados inválido");
const source = await readFile(path.join(root, "generated", config.data));
if (createHash("sha256").update(source).digest("hex") !== config.sha256)
  throw new Error("O conteúdo do JSON não corresponde ao manifesto.");
const { rows, catalog, manifest, ifdata_file: institutions } = JSON.parse(source);
if (!institutions || !/^ifdata-[a-f0-9]{16}\.json$/.test(institutions.file) ||
    config.ifdata?.file !== institutions.file || config.ifdata.sha256 !== institutions.sha256)
  throw new Error("Identificação inválida da base IFData");
const ifdata = await readFile(path.join(root, "generated", institutions.file));
if (createHash("sha256").update(ifdata).digest("hex") !== institutions.sha256)
  throw new Error("Integridade inválida da base IFData");
if (manifest.snapshot_id !== config.snapshot_id || rows.length !== manifest.rows)
  throw new Error("A coleta do resumo não corresponde à base publicada.");
const asOf = manifest.as_of.slice(0, 10);
const date = asOf.split("-").reverse().join("/");
const escapeHtml = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const summary = overviewRows(rows, catalog);
const cards = summary.map(row => {
  const trend = row.trend ? `<span class="monthly-trend ${row.trend.tone}">` +
    `<span class="visually-hidden">${row.trend.value ? escapeHtml(row.trend.text) + " no mês. " : "No mês. "}</span>` +
    `<span class="trend-value"><span aria-hidden="true">${row.trend.arrow}</span> ${escapeHtml(row.change)}</span></span>` : "";
  return `<article class="kpi" aria-labelledby="indicator-${row.code}">
    <h3 class="label" id="indicator-${row.code}">${escapeHtml(row.cardLabel)}</h3>
    <div class="value">${escapeHtml(row.cardValue)}</div>
    <div class="card-reference"><span>${escapeHtml(row.cardPeriod)}</span>${trend}</div>
  </article>`;
}).join("\n");
const details = summary.map(row => {
  const url = new URL(row.source_url);
  if (url.protocol !== "https:") throw new Error("Fonte inválida na Visão geral");
  return `<section class="indicator-info" data-code="${row.code}">
    <h3>${escapeHtml(row.label)}</h3>
    <p>${escapeHtml(panoramaValue(row))} · ${escapeHtml(row.period)}</p>
    <p>${escapeHtml(row.description)}</p>
    <a href="${escapeHtml(url.href)}">${escapeHtml(row.source)} · SGS ${row.code}</a>
  </section>`;
}).join("\n");
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
const result = await build({
  absWorkingDir: root,
  entryPoints: ["src/app.js"],
  outdir: "dist/assets",
  entryNames: "[name]-[hash]",
  chunkNames: "[name]-[hash]",
  bundle: true,
  splitting: true,
  format: "esm",
  minify: true,
  metafile: true,
  target: ["es2022"],
  legalComments: "linked",
});
const entry = Object.entries(result.metafile.outputs).find(
  ([, v]) => v.entryPoint === "src/app.js",
);
const js = path.relative("dist", entry[0]),
  css = path.relative("dist", entry[1].cssBundle);
const html = (await readFile(path.join(root, "index.html"), "utf8"))
  .replace("{{JS}}", js)
  .replace("{{CSS}}", css)
  .replace("{{DATA}}", config.data)
  .replaceAll("{{SITE}}", "https://lukasmonken.github.io/observatorio-credito-brasil/")
  .replaceAll("{{DESCRIPTION}}", escapeHtml(`PIB, inflação, Selic, desocupação, dólar, saldo comercial e finanças das famílias no Brasil. Consulte as fontes e baixe as séries. Coleta de ${date}.`))
  .replace("{{AS_OF}}", escapeHtml(asOf))
  .replace("{{DATE}}", escapeHtml(date))
  .replace("{{CARDS}}", () => cards)
  .replace("{{DETAILS}}", () => details);
await writeFile(path.join(dist, "index.html"), html);
await copyFile(path.join(root, "panorama.png"), path.join(dist, "panorama.png"));
await writeFile(path.join(dist, config.data), source);
await writeFile(path.join(dist, institutions.file), ifdata);
await writeFile(path.join(dist, ".nojekyll"), "");
if (!/^series-[a-f0-9]{16}\.parquet$/.test(config.parquet.file))
  throw new Error("Nome de arquivo Parquet inválido");
for (const name of ["site.json", config.parquet.file])
  await copyFile(path.join(root, "generated", name), path.join(dist, name));
console.log(`Site gerado: ${dist}`);

for (const item of config.inflation || []) {
  if (!/^inflation-[a-f0-9]{16}\.json$/.test(item.file)) throw new Error("Arquivo de inflação inválido");
  await copyFile(path.join(root, "generated", item.file), path.join(dist, item.file));
}
