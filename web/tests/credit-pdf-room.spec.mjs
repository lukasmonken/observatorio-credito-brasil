import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { indexRows } from "../src/bulletin-data.js";
import { buildCredit, creditEditions } from "../src/credit-bulletin.js";
import { creditHtml } from "../src/credit-pdf.js";

const read = name => JSON.parse(readFileSync(new URL("../generated/" + name, import.meta.url)));
// Sobra, em mm, no fim de cada página do PDF. A folha A4 tem 297 mm, com 14 mm de margem embaixo.
const room = async (page, bulletin) => {
  await page.setContent(creditHtml(bulletin, { asOf: "2026-12-31", font: readFileSync(new URL("../node_modules/@fontsource-variable/libre-franklin/files/libre-franklin-latin-wght-normal.woff2", import.meta.url)).toString("base64") }));
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(() => [...document.querySelectorAll("main")].map((m, i) => 283 - (m.getBoundingClientRect().height + (i ? 0 : document.querySelector("header").getBoundingClientRect().height)) * 25.4 / 96));
};

test("O PDF de juros e crédito guarda espaço para textos mais longos", async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.emulateMedia({ media: "print" });
  const config = read("site.json"), site = read(config.data), extra = id => read(config.extensions[id].file);
  const bases = { detail: extra("credit_detail"), states: extra("credit_states"), sectors: extra("sector_credit") }, index = indexRows(site.rows);
  for (const month of creditEditions(site.rows)) expect(Math.min(...await room(page, buildCredit(index, bases, month))), month).toBeGreaterThan(12);

  // O pior caso: dados atrasados em meses diferentes, nomes mais longos nos destaques e a mudança contábil no caminho.
  const month = "2025-12-01", before = "2025-11-01", { detail, states, sectors } = structuredClone(bases);
  const cut = base => { const n = base.dates.indexOf(before) + 1; base.dates.length = n; for (const list of Object.values(base.series)) list.length = n; };
  [detail, states, sectors].forEach(cut);
  const last = detail.dates.length - 1, rate = (segment, name, change) => { const list = detail.series[detail.modalities.find(m => m.segment === segment && m.name === name).rate]; list[last] = list[last - 12] + change; };
  rate("PF", "Crédito pessoal não consignado", 211.11); rate("PF", "Aquisição de outros bens", 201.11); rate("PJ", "Aquisição de outros bens", 200.11);
  rate("PJ", "Antecipação de faturas de cartão", -211.11); rate("PJ", "Financiamento a exportações", -201.11); rate("PJ", "Duplicatas e recebíveis", -200.11);
  const names = sectors.sectors.flatMap(s => s.activities.map(a => [a.code, (s.name + a.name).length])).sort((a, b) => b[1] - a[1]).slice(0, 10);
  for (const [code] of names) sectors.series[code] = sectors.series[code].map(() => 300000);
  const late = new Set([20716, 21084, 21083, 29034, 20622]), rows = site.rows.filter(r => !(late.has(r.code) && r.date === month));
  const bulletin = buildCredit(indexRows(rows), { detail, states, sectors }, month);
  expect(bulletin.facts[5]).toMatch(/^Em um ano até novembro de 2025, .*crédito pessoal não consignado \(famílias\).*antecipação de faturas de cartão \(empresas\)/);
  const worst = await room(page, bulletin);
  expect(Math.min(...worst), worst.map(v => v.toFixed(1)).join(" ")).toBeGreaterThan(12);
});
