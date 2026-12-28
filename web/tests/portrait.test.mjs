import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cityStates, latestQuarter, portraitRows } from "../src/state-portrait.js";
import { wrapText } from "../src/social.js";
import { readShare } from "../src/share.js";

const read = path => JSON.parse(readFileSync(new URL("../../data/" + path, import.meta.url)));
const [credit, income, informality, housing] = ["credit_states", "state_income", "informality", "housing"].map(n => read("extensions/" + n + ".json"));
const sources = { credit, income, informality, labor: read("regional/desocupacao.json") };

test("todos os estados têm todas as medidas no trimestre do retrato", () => {
  const quarter = latestQuarter(sources), { brazil, states } = portraitRows(sources, quarter);
  assert.ok(quarter >= "2026-3");
  assert.equal(states.length, 27);
  for (const row of [brazil, ...states]) for (const key of ["income", "income_change", "unemployment", "unemployment_change", "informality", "informality_change",
    "underuse", "underuse_change", "default_pf", "default_pj", "default_pj_change", "balance", "growth"]) assert.ok(Number.isFinite(row[key]), row.name + " " + key);
});

test("valores do 3º trimestre de 2026 conferem com as bases", () => {
  const { states, brazil } = portraitRows(sources, "2026-3"), bahia = states.find(s => s.id === "BA");
  const code = income.places.find(p => p.name === "Bahia").code, i = income.dates.indexOf("2026-3");
  assert.equal(bahia.income, income.series[code][i]);
  assert.equal(brazil.income, income.series[1][i]);
  assert.equal(bahia.informality, informality.series.places.find(p => p.name === "Bahia").informality[informality.quarters.indexOf("2026-3")]);
});

test("cada cidade do FipeZAP pertence a um único estado", () => {
  const listed = Object.values(cityStates).flat(), published = Object.keys(housing.prices.sale).filter(c => c !== "Índice FipeZAP");
  assert.equal(new Set(listed).size, listed.length);
  // Uma cidade retirada pela fonte some da tela. Uma cidade nova só aparece depois de incluída na lista.
  assert.ok(published.filter(c => listed.includes(c)).length >= 50);
  assert.ok(Object.keys(cityStates).every(id => credit.places.some(p => p.id === id)));
});

test("texto da imagem quebra por palavra e corta com reticências", () => {
  const measure = text => text.length;
  assert.deepEqual(wrapText(measure, "um dois três quatro", 8), ["um dois", "três", "quatro"]);
  assert.deepEqual(wrapText(measure, "um dois três quatro", 8, 2), ["um dois", "três…"]);
  assert.deepEqual(readShare("#comparison?v=1&comparison-view=portrait&portrait-state=BA").state, { "comparison-view": "portrait", "portrait-state": "BA" });
});
