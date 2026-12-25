import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { reading, stocks, yearInflation } from "../src/sector-credit.js";

const data = JSON.parse(readFileSync(new URL("../../data/extensions/sector_credit.json", import.meta.url)));

test("Setores somam o total e demais serviços completam os serviços", () => {
  const all = stocks(data), i = data.dates.indexOf("2026-10-01"), at = key => all.get(key)[i];
  assert.equal(at("total"), data.sectors.reduce((sum, s) => sum + at(s.key), 0));
  const services = at("services") + at("commerce") + at("transport") + at("government");
  assert.ok(Math.abs(services - data.series[data.services][i]) <= 10);
});

test("Variação desconta a inflação e exige 12 meses", () => {
  const values = Array.from({ length: 13 }, (_, i) => i === 12 ? 121 : 100), total = values.map(() => 1000);
  const last = reading(values, total, 12, 1.1);
  assert.equal(last.share, 12.1);
  assert.ok(Math.abs(last.growth - 21) < 1e-9 && Math.abs(last.real - 10) < 1e-9);
  assert.equal(reading(values, total, 12, null).real, null);
  assert.deepEqual([reading(values, total, 11, 1.1).growth, reading(values, total, 11, 1.1).real], [null, null]);
});

test("Inflação de 12 meses não aceita lacuna", () => {
  const ipca = new Map(Array.from({ length: 12 }, (_, m) => ["2025-" + String(m + 1).padStart(2, "0") + "-01", 1]));
  assert.ok(Math.abs(yearInflation(ipca, "2025-12-01") - 1.01 ** 12) < 1e-12);
  assert.equal(yearInflation(ipca, "2025-11-01"), null);
  ipca.set("2025-06-01", null);
  assert.equal(yearInflation(ipca, "2025-12-01"), null);
});
