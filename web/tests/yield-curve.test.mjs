import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { curveId, curveKinds, forwards, yieldCurve } from "../src/yield-curve.js";
import { readShare } from "../src/share.js";

const title = (maturity, rate, history = []) => ({ kind: "Tesouro Prefixado", maturity, buy_rate: rate, history });

test("Curva separa as três datas e deixa fora prazos de até um ano", () => {
  const titles = [title("2030-01-01", 13, [["2025-12-30", 12, 1], ["2026-11-30", 12.5, 1]]), title("2027-01-01", 14, [["2025-12-30", 11, 1]]), title("2028-01-01", 13.5, [["2026-11-30", 13.8, 1]])];
  const [now, month, year] = yieldCurve(titles, "Tesouro Prefixado", "2026-12-23");
  assert.deepEqual(now.rows.map(r => [r.maturity, r.rate]), [["2028-01-01", 13.5], ["2030-01-01", 13]]);
  assert.deepEqual([month.date, month.rows.map(r => r.rate)], ["2026-11-30", [13.8, 12.5]]);
  // Um ano antes, o título de 2027 ainda tinha mais de um ano de prazo.
  assert.deepEqual([year.date, year.rows.map(r => r.rate)], ["2025-12-30", [11, 12]]);
  assert.deepEqual(yieldCurve(titles, "Tesouro IPCA+", "2026-12-23"), []);
});

test("Juros embutidos levam do vencimento curto ao longo", () => {
  // 10% por um ano e 12% ao ano por dois anos: o segundo ano rende 1,12² ÷ 1,10 − 1.
  const [first, second] = forwards({ date: "2024-01-01", rows: [{ maturity: "2025-01-01", rate: 10 }, { maturity: "2026-01-01", rate: 12 }] });
  assert.deepEqual([first.from, first.rate], [null, 10]);
  assert.ok(Math.abs(second.rate - 100 * (1.12 ** 2 / 1.10 - 1)) < 0.01, String(second.rate));
  const flat = forwards({ date: "2024-01-01", rows: [{ maturity: "2025-01-01", rate: 11 }, { maturity: "2029-01-01", rate: 11 }] });
  assert.ok(Math.abs(flat[1].rate - 11) < 1e-9);
});

test("Base publicada tem curva de prefixados, e o endereço guarda a escolha", () => {
  const base = JSON.parse(readFileSync(new URL("../../data/extensions/treasury_direct.json", import.meta.url)));
  assert.ok(yieldCurve(base.titles, "Tesouro Prefixado", base.date)[0].rows.length > 1);
  for (const [kind] of curveKinds)
    assert.equal(readShare("#inflation?v=1&inflation-view=direct&direct-curve=" + curveId(kind)).state["direct-curve"], curveId(kind));
});
