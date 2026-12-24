import test from "node:test";
import assert from "node:assert/strict";
import { pressure } from "../src/pressure.js";

const date = i => `${2011 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, "0")}-01`;
const rows = (n, f) => Array.from({ length: n }, (_, i) => ({ date: date(i), original: f(i) }));
const sample = (change = {}) => new Map([[29037, rows(25, i => 30 + i)], [29034, rows(25, i => 44 - i)], [21084, rows(26, i => 3 + i / 4)],
  ...Object.entries(change).map(([k, v]) => [Number(k), v])]);

test("posições vão de 0 a 100 e o indicador é a média das três", () => {
  const { rows: result, ranges } = pressure(sample());
  assert.equal(result.length, 25); // O mês extra da inadimplência fica fora, inclusive dos extremos.
  assert.deepEqual(ranges[2].max, { date: date(24), value: 9 });
  assert.deepEqual([result[0].debt_position, result[0].service_position, result[0].arrears_position], [0, 100, 0]);
  assert.ok(Math.abs(result.at(-1).index - 200 / 3) < 1e-9);
  assert.equal(result.at(-1).without_arrears, 50);
  assert.equal(result[12].index, 50);
});

test("mês incompleto não é estimado", () => {
  const debt = rows(26, i => i === 5 ? null : 30 + i);
  const { rows: result } = pressure(sample({ 29037: debt, 29034: rows(26, i => 44 - i) }));
  assert.equal(result.length, 25);
  assert.ok(!result.some(r => r.date === date(5)));
});

test("sem série, com pouca história ou sem variação não há indicador", () => {
  for (const change of [{ 29037: [] }, { 29037: rows(12, i => i) }, { 29034: rows(25, () => 20) }])
    assert.equal(pressure(sample(change)), null);
});
