import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cdiShare, simulate, taxRate } from "../src/savings.js";
import { readShare } from "../src/share.js";

const base = JSON.parse(readFileSync(new URL("../../data/extensions/savings.json", import.meta.url)));
const map = (code, from) => new Map(base.series[code].map((v, i) => [base.dates[i + base.dates.indexOf(from)], v]));
const cdi = map("4391", base.dates[0]), savings = map("196", base.new_start), none = new Map(base.dates.map(d => [d, 0]));

test("imposto muda no prazo previsto na lei", () => {
  assert.deepEqual([180, 181, 360, 361, 720, 721].map(taxRate), [22.5, 20, 20, 17.5, 17.5, 15]);
});

test("conta coincide com a Calculadora do Cidadão", () => {
  const last = share => simulate(1000, { cdi, savings, ipca: none }, "2015-01-01", "2026-12-01", share).at(-1);
  assert.equal(last(100).savings.toFixed(2), "2078.97");
  for (const [share, expected] of [[90, 2783.19], [100, 3118.36], [110, 3493.87], [120, 3914.58]])
    assert.ok(Math.abs(last(share).gross - expected) < 0.15, share + ": " + last(share).gross);
  assert.equal(cdiShare(1, 100), 1);
});

test("resgate exclui o próprio mês e desconta o imposto só do rendimento", () => {
  const flat = new Map([["2025-01-01", 1], ["2025-02-01", 2], ["2025-03-01", 50]]);
  const rows = simulate(100, { cdi: flat, savings: flat, ipca: flat }, "2025-01-01", "2025-03-01");
  assert.deepEqual(rows.map(r => r.date), ["2025-01-01", "2025-02-01", "2025-03-01"]);
  assert.ok(Math.abs(rows[2].gross - 103.02) < 1e-9);
  assert.ok(Math.abs(rows[2].net - (100 + 3.02 * 0.775)) < 1e-9);
  assert.ok(Math.abs(rows[2].savings - 103.02) < 1e-9);
});

test("link recusa valor fora do formato", () => {
  assert.equal(readShare("#inflation?v=1&savings-value=abc").state["savings-value"], undefined);
  assert.equal(readShare("#inflation?v=1&savings-value=5.000%2C00").state["savings-value"], "5.000,00");
});
