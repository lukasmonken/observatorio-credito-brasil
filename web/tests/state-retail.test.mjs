import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { growth, retailRow, retailRows } from "../src/state-retail.js";
import { readShare } from "../src/share.js";

const data = JSON.parse(readFileSync(new URL("../../data/extensions/state_retail.json", import.meta.url)));

test("Variações conferem com um exemplo feito à mão", () => {
  const dates = Array.from({ length: 26 }, (_, i) => (2020 + Math.floor(i / 12)) + "-" + String(i % 12 + 1).padStart(2, "0") + "-01");
  // 12 meses em 100, 12 em 110, janeiro em 132 e fevereiro em 99.
  const volume = [...Array(12).fill(100), ...Array(12).fill(110), 132, 99], near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + " " + b);
  const row = retailRow({ dates, series: { volume: { A: volume }, adjusted: { A: volume }, revenue: { A: volume } } }, "A", 25);
  near(row.before, -10);
  near(row.month, -25);
  near(row.year, 100 * (231 / 220 - 1));
  near(row.twelve, 100 * ((1100 + 231) / (1000 + 220) - 1));
  assert.equal(growth(volume, 22, 12, 12), null);
  near(growth(volume, 23, 12, 12), 10);
});

test("Lista traz os 27 estados em ordem, com o Brasil à parte", () => {
  const i = data.dates.indexOf("2026-10-01"), { brazil, states } = retailRows(data, i);
  assert.equal(states.length, 27);
  assert.ok(states.every((s, k) => !k || states[k - 1].twelve >= s.twelve));
  assert.ok(Number.isFinite(brazil.month));
});

test("Link guarda estado, mês e medida", () => {
  const { page, state } = readShare("#comparison?v=1&comparison-view=retail&retail-state=PE&retail-date=2020-04-01&retail-metric=index&retail-other=CE");
  assert.equal(page, "comparison");
  assert.deepEqual([state["retail-state"], state["retail-date"], state["retail-metric"], state["retail-other"]], ["PE", "2020-04-01", "index", "CE"]);
});
