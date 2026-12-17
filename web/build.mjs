import { build } from "esbuild";
import { createHash } from "node:crypto";
import { panoramaRows, panoramaValue, referenceLabel } from "./src/panorama.js";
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
const { rows, catalog, manifest } = JSON.parse(source);
if (manifest.snapshot_id !== config.snapshot_id || rows.length !== manifest.rows)
  throw new Error("A coleta do resumo não corresponde à base publicada.");
const asOf = manifest.as_of.slice(0, 10);
const date = asOf.split("-").reverse().join("/");
const escapeHtml = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const cards = panoramaRows(rows, catalog).map(row => {
  const url = new URL(row.source_url);
  if (url.protocol !== "https:") throw new Error("Fonte inválida no Panorama Brasil");
  return `<article class="kpi">
    <h3 class="label">${escapeHtml(row.label)}</h3>
    <div class="value">${escapeHtml(panoramaValue(row))}</div>
    <small>${escapeHtml(referenceLabel(row.date, row.period))}</small>
    <p class="note panorama-description">${escapeHtml(row.description)}</p>
    <p class="panorama-source">${escapeHtml(row.source)} · SGS ${row.code}</p>
    <div class="panorama-links"><a href="${escapeHtml(url.href)}" aria-label="Consultar fonte de ${escapeHtml(row.label)}">Consultar fonte</a></div>
  </article>`;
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
  .replaceAll("{{DESCRIPTION}}", escapeHtml(`PIB, inflação, Selic, desocupação, dólar e saldo comercial do Brasil. Consulte as fontes e baixe as séries. Coleta de ${date}.`))
  .replace("{{AS_OF}}", escapeHtml(asOf))
  .replace("{{DATE}}", escapeHtml(date))
  .replace("{{CARDS}}", () => cards);
await writeFile(path.join(dist, "index.html"), html);
await copyFile(path.join(root, "panorama.png"), path.join(dist, "panorama.png"));
await writeFile(path.join(dist, config.data), source);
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
