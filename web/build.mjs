import { build } from "esbuild";
import { createHash } from "node:crypto";
import { accountServer } from "./src/account-server.js";
import { transformLabels, unit } from "./src/model.js";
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
const { labels, regional_labor, rows, catalog, manifest, focus, extensions, inflation_files, history_file, ifdata_file: institutions } = JSON.parse(source);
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
const summary = overviewRows(rows, catalog, focus);
const cards = summary.map(row => {
  const trend = row.trend ? `<span class="monthly-trend ${row.trend.tone}">` +
    `<span class="visually-hidden">${row.trend.value ? escapeHtml(row.trend.text) + " no mês. " : "No mês. "}</span>` +
    `<span class="trend-value"><span aria-hidden="true">${row.trend.arrow}</span> ${escapeHtml(row.change)}</span></span>` : "";
  const comparison = row.comparison ? `<span class="card-comparison">${escapeHtml(row.comparison)}</span>` : "";
  return `<article class="kpi" aria-labelledby="indicator-${row.code}">
    <h3 class="label" id="indicator-${row.code}">${escapeHtml(row.cardLabel)}</h3>
    <div class="value">${escapeHtml(row.cardValue)}</div>
    <div class="card-reference"><span>${escapeHtml(row.cardPeriod)}</span>${trend}${comparison}</div>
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
// O pacote pronto do ExcelJS incorpora seu próprio uuid, fora do lockfile.
// Isolar os adaptadores para que só sejam carregados ao baixar o Excel.
const excel = await build({
  absWorkingDir: root,
  entryPoints: ["exceljs/lib/exceljs.bare.js"],
  outfile: "generated/exceljs.cjs",
  bundle: true,
  format: "cjs",
  platform: "browser",
  metafile: true,
  target: ["es2022"],
  legalComments: "inline",
  inject: ["./excel-globals.js"],
  plugins: [{
    name: "exceljs-xlsx",
    setup(builder) {
      // XLSX em memória, sem arquivos ou senhas. O CSV é gerado por model.js.
      builder.onResolve({ filter: /^(fs|crypto|fast-csv)$/ }, ({ path, importer }) => {
        if (/[/\\]exceljs[/\\]lib[/\\]/.test(importer))
          return { path, namespace: "exceljs-unused" };
      });
      builder.onLoad({ filter: /.*/, namespace: "exceljs-unused" }, () => ({
        contents: "module.exports = {};",
      }));
    },
  }],
});
const inputs = Object.keys(excel.metafile.inputs);
if (!inputs.some(file => file.includes("/uuid/dist/")) ||
    inputs.some(file => /node_modules\/(exceljs\/dist|glob|unzipper)\//.test(file)))
  throw new Error("O ExcelJS deve usar o uuid instalado e excluir os módulos de arquivos do Node.");
const result = await build({
  absWorkingDir: root,
  entryPoints: ["src/app.js", "src/embed.js"],
  outdir: "dist/assets",
  entryNames: "[name]-[hash]",
  chunkNames: "[name]-[hash]",
  alias: { exceljs: "./generated/exceljs.cjs" },
  bundle: true,
  splitting: true,
  format: "esm",
  minify: true,
  metafile: true,
  target: ["es2022"],
  loader: { ".woff2": "file" },
  legalComments: "linked",
});
const assets = source => {
  const [file, { cssBundle }] = Object.entries(result.metafile.outputs).find(([, v]) => v.entryPoint === source);
  return [file, cssBundle].map(name => path.relative("dist", name));
};
const [js, css] = assets("src/app.js");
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
// O navegador só executa os scripts do próprio site e os trechos do index.html identificados pelo hash.
// Plotly e gráficos aplicam estilos na página, por isso style-src aceita estilos embutidos.
const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map(([, code]) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`);
if (/\son[a-z]+=/i.test(html)) throw new Error("O index.html não pode usar eventos embutidos. A política de segurança os bloqueia.");
const policy = [
  "default-src 'none'",
  `script-src 'self' ${inline.join(" ")}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: blob:",
  `connect-src 'self' ${accountServer}`,
  "frame-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");
await writeFile(path.join(dist, "index.html"), html.replace("{{CSP}}", () => policy));
// Página enxuta para outros sites. Não tem conta nem formulário, e só lê os arquivos das séries escolhidas.
const [embedJs, embedCss] = assets("src/embed.js");
await writeFile(path.join(dist, "embed.html"), `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta name="robots" content="noindex" />
    <title>Gráfico · Observatório Econômico do Brasil</title>
    <link rel="stylesheet" href="${embedCss}" />
    <script type="module" src="${embedJs}"></script>
  </head>
  <body class="embed">
    <main><p class="note" role="status">Carregando gráfico…</p><noscript>Ative o JavaScript para ver o gráfico.</noscript></main>
  </body>
</html>
`);
// Endereços fixos, sem hash: o gráfico incorporado precisa continuar valendo depois de cada coleta.
await mkdir(path.join(dist, "embed"));
for (const [id, item] of Object.entries(extensions))
  await copyFile(path.join(root, "generated", item.file), path.join(dist, "embed", "base-" + id + ".json"));
// O que as abas complementares usam da base principal: IPCA, INPC, alimentos, INCC-M, saldos rural e imobiliário e desocupação por estado.
await writeFile(path.join(dist, "embed", "apoio.json"), JSON.stringify({ manifest: { created_at: manifest.created_at, as_of: manifest.as_of },
  regional_labor, rows: rows.filter(r => [433, 188, 1635, 7456, 20609, 20612].includes(r.code)) }));
const byCode = Map.groupBy(rows, r => r.code);
for (const spec of catalog) {
  const own = byCode.get(spec.code);
  // A página Comparações põe em base 100 toda série que não é variação. O índice é calculado na tela, conforme o período.
  const metrics = [...new Set([...spec.allowed_transforms, ...(spec.measure_type === "variation" ? [] : ["base100"])])];
  await writeFile(path.join(dist, "embed", spec.code + ".json"), JSON.stringify({
    schema_version: 1, code: spec.code, name: spec.name, short_name: spec.short_name, as_of: asOf,
    metrics: Object.fromEntries(metrics.map(m => [m, { label: transformLabels(labels, spec.code)[m], group: labels[m], unit: unit(spec, m, manifest) }])),
    dates: own.map(r => r.date), periods: own.map(r => r.reference_period),
    values: Object.fromEntries([...new Set(["original", ...metrics])].filter(m => m !== "base100").map(m => [m, own.map(r => r[m] ?? null)])),
  }));
}
await copyFile(path.join(root, "panorama.png"), path.join(dist, "panorama.png"));
await writeFile(path.join(dist, config.data), source);
await writeFile(path.join(dist, institutions.file), ifdata);
// A licença OFL acompanha o arquivo da fonte.
await copyFile(path.join(root, "node_modules/@fontsource-variable/libre-franklin/LICENSE"), path.join(dist, "assets/libre-franklin-OFL.txt"));
await writeFile(path.join(dist, ".nojekyll"), "");
if (!/^series-[a-f0-9]{16}\.parquet$/.test(config.parquet.file))
  throw new Error("Nome de arquivo Parquet inválido");
for (const name of ["site.json", config.parquet.file])
  await copyFile(path.join(root, "generated", name), path.join(dist, name));
if (JSON.stringify(config.extensions) !== JSON.stringify(extensions) ||
    JSON.stringify(config.inflation.map(i => JSON.stringify(i)).sort()) !== JSON.stringify(Object.values(inflation_files).map(i => JSON.stringify(i)).sort()))
  throw new Error("O inventário de bases complementares diverge do conteúdo.");
if (!history_file || JSON.stringify(config.history) !== JSON.stringify(history_file))
  throw new Error("Identificação inválida do histórico de revisões.");
async function copyDataset(item, prefix) {
  if (!/^[a-f0-9]{64}$/.test(item.sha256) || item.file !== prefix + "-" + item.sha256.slice(0,16) + ".json")
    throw new Error("Nome de arquivo complementar inválido");
  const bytes = await readFile(path.join(root, "generated", item.file));
  if (createHash("sha256").update(bytes).digest("hex") !== item.sha256)
    throw new Error("Integridade inválida de " + item.file);
  await writeFile(path.join(dist, item.file), bytes);
}
await copyDataset(history_file, "history");
for (const item of Object.values(extensions)) await copyDataset(item, "extension");
for (const item of config.inflation) {
  await copyDataset(item, "inflation");
  for (const loc of Object.values(item.regional)) await copyDataset(loc, "inflation");
}
console.log(`Site gerado: ${dist}`);
