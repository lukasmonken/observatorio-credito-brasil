import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gdpRows, sectorRows, sectors } from "../src/state-gdp.js";
import { readShare } from "../src/share.js";

const data = JSON.parse(readFileSync(new URL("../../data/extensions/state_gdp.json", import.meta.url)));
const small = { years: [2021, 2022], sector_years: [2022], places: [{ id: "AA", name: "A" }, { id: "BB", name: "B" }],
  gdp: { AA: [100, 300], BB: [300, 100] }, per_capita: { AA: [10, 30], BB: [10, 5] },
  sectors: Object.fromEntries(Object.keys(sectors).map(k => [k, { AA: [k === "trade" ? 150 : k === "mining" ? 50 : 0], BB: [k === "public" ? 100 : 0] }])) };

test("Partes, PIB por habitante e posição conferem com um exemplo feito à mão", () => {
  const { brazil, states } = gdpRows(small, 2022);
  assert.deepEqual(states.map(s => [s.id, s.share, s.main]), [["AA", 75, "Comércio e oficinas"], ["BB", 25, "Governo, com educação e saúde públicas"]]);
  // 10 pessoas em A e 20 em B: 400 ÷ 30.
  assert.ok(Math.abs(brazil.per_capita - 400 / 30) < 1e-9);
  assert.ok(Math.abs(states[0].relative - 125) < 1e-9);
  const [trade, mining] = sectorRows(small, "AA", 2022);
  assert.deepEqual([trade.key, trade.share, trade.brazil, mining.share], ["trade", 75, 50, 25]);
  assert.deepEqual(sectorRows(small, "AA", 2021), []);
});

test("Base publicada soma 100% em todos os anos", () => {
  for (const year of data.years) {
    const { states, brazil } = gdpRows(data, year);
    assert.equal(states.length, 27);
    assert.ok(Math.abs(states.reduce((a, s) => a + s.share, 0) - 100) < 1e-9);
    assert.ok(states.some(s => s.per_capita > brazil.per_capita) && states.some(s => s.per_capita < brazil.per_capita));
  }
  for (const year of data.sector_years) for (const { id } of data.places)
    for (const key of ["share", "brazil"]) assert.ok(Math.abs(sectorRows(data, id, year).reduce((a, r) => a + r[key], 0) - 100) < 1e-9);
});

test("Link guarda o estado, o ano e a comparação", () => {
  const state = { "comparison-view": "gdp", "gdp-state": "MT", "gdp-year": "2020", "gdp-metric": "gdp", "gdp-other": "GO" };
  assert.deepEqual(readShare("#comparison?v=1&" + new URLSearchParams(state)).state, state);
});
