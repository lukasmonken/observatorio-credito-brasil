import test from "node:test";
import assert from "node:assert/strict";
import { averages, evolution, monthsOf } from "../src/bank-rates.js";
import { readShare } from "../src/share.js";

const near = (a, b, d = 1e-9) => assert.ok(Math.abs(a - b) <= d, a + " ≠ " + b);
const year = monthly => 100 * ((1 + monthly / 100) ** 12 - 1);
const history = { dates: ["2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01", "2026-12-01"], complete: { W: "2026-11-01", M: "2026-10-01" }, until: "2026-12-11",
  series: { personal: { "00000001": [0, year(1), year(2), year(3), year(4), year(9)], "00000002": [1, year(2), null, year(2)], "00000003": [4, year(5)] } } };

test("separa os meses fechados do mês em andamento", () => {
  assert.deepEqual(monthsOf(history, { frequency: "W" }), { closed: history.dates.slice(0, 4), current: "2026-12-01" });
  assert.deepEqual(monthsOf(history, { frequency: "M" }), { closed: history.dates.slice(0, 3), current: undefined });
});

test("média usa a taxa ao mês e só os meses com dados", () => {
  const rows = averages(history, "personal", history.dates.slice(1, 4));
  assert.deepEqual(rows.map(r => [r[0], r[3]]), [["00000002", 2], ["00000001", 3]]);
  near(rows[0][1], 2);
  near(rows[1][1], 3);
  near(rows[1][2], year(3));
  assert.deepEqual(averages(history, "personal", ["2026-12-01"]).map(r => r[2]), [year(5), year(9)]);
  assert.deepEqual(averages(history, "personal", ["2020-01-01"]), []);
});

test("evolução traz a taxa do meio, o banco e o número de instituições", () => {
  const rows = evolution(history, "personal", history.dates.slice(0, 4), "00000002");
  assert.deepEqual(rows.map(r => r.count), [1, 2, 1, 2]);
  assert.deepEqual(rows.map(r => r.bank), [null, year(2), null, year(2)]);
  near(rows[3].median, (year(2) + year(4)) / 2);
});

test("link aceita só períodos conhecidos", () => {
  const read = q => readShare("#ifdata?v=1&ifdata-view=rates&" + q).state;
  assert.equal(read("rates-period=12")["rates-period"], "12");
  assert.equal(read("rates-period=5")["rates-period"], undefined);
  assert.equal(read("rates-month=2024-03-01")["rates-month"], "2024-03-01");
  assert.equal(read("rates-month=2024-03-05")["rates-month"], undefined);
});
