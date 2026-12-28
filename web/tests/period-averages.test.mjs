import test from "node:test";
import assert from "node:assert/strict";
import { averageOf, lastMonths } from "../src/period-averages.js";

test("Média usa os últimos meses e exige todos eles", () => {
  assert.equal(averageOf([9, 1, 2, 3], 3), 2);
  assert.equal(averageOf([9, 1, 2, 3], 1), 3);
  assert.equal(averageOf([1, 2], 3), null);
  assert.equal(averageOf([1, null, 3], 3), null);
});

test("Juros ao ano são somados na taxa mensal", () => {
  // 1% e 3% ao mês têm média de 2% ao mês, ou 26,82% ao ano.
  const yearly = m => 100 * ((1 + m / 100) ** 12 - 1);
  assert.ok(Math.abs(averageOf([yearly(1), yearly(2), yearly(3)], 3, true) - yearly(2)) < 1e-9);
  assert.ok(Math.abs(averageOf([20, 20, 20], 3, true) - 20) < 1e-9);
});

test("Mês sem dado não é pulado", () => {
  const months = lastMonths([{ date: "2026-01-01", original: 1 }, { date: "2026-03-01", original: 3 }], "2026-03-01");
  assert.equal(months.length, 12);
  assert.deepEqual(months.slice(-3), [1, null, 3]);
  assert.equal(averageOf(months, 3), null);
});
