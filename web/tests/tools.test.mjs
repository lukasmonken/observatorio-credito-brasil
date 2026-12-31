import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildBulletin, editions, indexRows, show } from "../src/bulletin-data.js";
import { chartSvg, bulletinHtml } from "../src/bulletin-pdf.js";
import { calculators } from "../src/calculators.js";
import { embedAddress, readEmbed } from "../src/embed-options.js";
import { readShare, shareHash } from "../src/share.js";

const read = name => JSON.parse(readFileSync(new URL("../generated/" + name, import.meta.url)));
const data = read(read("site.json").data), index = indexRows(data.rows), months = editions(data.rows);
const find = (bulletin, code, metric = "original") => bulletin.groups.flatMap(g => g.rows).find(r => r.code === code && r.metric === metric);

test("edição mais recente segue o IPCA e as doze edições têm todos os indicadores", () => {
  assert.equal(months.length, 12);
  assert.equal(months[0], data.rows.filter(r => r.code === 433 && r.original !== null).at(-1).date);
  for (const month of months) {
    const bulletin = buildBulletin(index, month);
    for (const row of bulletin.groups.flatMap(g => g.rows)) {
      assert.ok(Number.isFinite(row.values[0]), month + " " + row.label);
      assert.equal(row.values[0], index.get(row.code).get(row.date)[row.metric]);
      assert.ok(row.date <= month);
    }
    // Os grupos podem chegar depois do índice geral na edição mais nova.
    if (month !== months[0]) assert.equal(bulletin.inflation.length, 9);
    assert.ok(bulletin.charts.every(c => c.points.length === 61));
  }
});

test("valores de julho de 2026 usam só o que cabe na edição", () => {
  const bulletin = buildBulletin(index, "2026-07-01"), gdp = find(bulletin, 22109, "qoq_pct"), jobs = find(bulletin, 24369);
  // O 3º trimestre começa em julho, mas só termina em setembro.
  assert.equal(gdp.reference, "2º tri/2026");
  assert.equal(gdp.values[1], index.get(22109).get("2026-01-01").qoq_pct);
  assert.equal(jobs.reference, "05/2026–07/2026");
  assert.equal(jobs.values[1], index.get(24369).get("2026-04-01").original);
  assert.equal(find(bulletin, 433, "inflation12").values[2], index.get(433).get("2025-07-01").inflation12);
  // Atividade e desocupação saem com uma casa, como na fonte. Taxas de juros e inflação, com duas.
  assert.deepEqual([show(-0.42, "%", 22109), show(5.04, "%", 24369), show(-0.04, "%", 24364), show(4.82, "%", 433)], ["−0,4%", "5,0%", "0,0%", "4,82%"]);
  for (const code of [22109, 24364, 21859, 1455, 23982, 24369]) assert.match(bulletin.groups.flatMap(g => g.rows).find(r => r.code === code).value, /^−?\d+,\d%$/);
  // Na série 5793, valor positivo é déficit.
  assert.equal(find(bulletin, 5793).label, "Déficit primário em 12 meses (% do PIB)");
  assert.deepEqual([show(null, "%"), show(5.6612, "R$", 3698), show(3698.4, "R$", 24382), show(4.5, "% a.a.")], ["—", "R$ 5,66", "R$ 3.698", "4,50%"]);
});

test("gráficos do PDF interrompem lacunas e o texto é tratado como texto", () => {
  const points = Array.from({ length: 13 }, (_, i) => ({ date: `${2025 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, "0")}-01`, value: i === 5 ? null : i }));
  const svg = chartSvg({ title: "A <b>", points });
  assert.equal(svg.match(/ d="([^"]+)"/)[1].split("M").length, 3);
  assert.ok(!svg.includes("<b>"));
  assert.equal(chartSvg({ title: "x", points: points.map(p => ({ ...p, value: null })) }), "");
  const names = new Map(data.catalog.map(s => [s.code, s.name]));
  const html = bulletinHtml(buildBulletin(index, months[0]), { names, asOf: "2026-12-26", font: "" });
  assert.ok(html.includes("Coleta: 26/12/2026"));
  assert.ok(!/undefined|NaN|null/.test(html));
});

test("calculadoras apontam para telas que existem", () => {
  for (const [name, page, view] of calculators.flatMap(g => g.items))
    assert.equal(readShare(shareHash(page, { [page + "-view"]: view })).state[page + "-view"], view, name);
});

test("endereço de aba complementar guarda filtros, posição e tema", () => {
  const panel = "#comparison?v=1&comparison-view=portrait&portrait-state=BA";
  assert.equal(embedAddress({ panel, index: 0, theme: "light" }), "embed.html" + panel);
  assert.equal(embedAddress({ panel, index: 1, theme: "dark", years: "5" }), "embed.html?grafico=2&anos=5&tema=escuro" + panel);
  assert.deepEqual(readEmbed("?grafico=2&anos=5&tema=escuro", panel), { panel, index: 1, years: 5, theme: "dark" });
  assert.equal(readEmbed("?grafico=0", panel), null);
});
