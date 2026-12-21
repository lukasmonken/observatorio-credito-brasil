import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { historicalContext } from "../src/history-context.js";
import { monthDate, monthNumber } from "../src/model.js";
import { moneyRows, priceFactors, supportsMoney } from "../src/money.js";
import { accounts } from "../src/treasury.js";
import { readShare, shareHash } from "../src/share.js";

const read = file => JSON.parse(readFileSync(new URL("../generated/" + file, import.meta.url), "utf8"));
const data = read(read("site.json").data);
const rows = code => data.rows.filter(r => r.code === code);
const sequence = (start, values, step = 1) => values.map((original, i) => ({
  date: monthDate(monthNumber(start) + i * step), original,
}));

test("Contexto conta apenas valores inferiores, identifica empates e preserva a data final", () => {
  const sample = sequence("2020-01-01", [2, null, 1, 3, 3, 2]);
  const s = historicalContext(sample, 432, "original");
  assert.equal(s.percentile, 20);
  assert.equal(s.mean, 2.2);
  assert.equal(s.n, 5);
  assert.equal(s.tied, 2);
  assert.equal(s.min.date, "2020-03-01");
  assert.equal(s.max.date, "2020-05-01");
  for (const series of [sample.slice(0, 2), sample.slice(-1)])
    assert.equal(historicalContext(series, 432, "original").percentile, null);
  assert.equal(historicalContext([], 432, "original"), null);
  assert.equal(historicalContext(sequence("2020-01-01", [0.3, 0.1 + 0.2]), 432, "original").tied, 2);
});

test("Janelas usam o calendário, respeitam trimestres, acumulados e a quebra de 2025", () => {
  const sample = sequence("2014-01-01", Array.from({ length: 144 }, (_, i) => i));
  assert.equal(historicalContext(sample, 432, "original").n, 120);
  assert.equal(historicalContext(sample, 432, "original", "all").n, 144);
  assert.equal(historicalContext(sample.filter((_, i) => i % 3 === 0), 22109, "original", "1").n, 4);
  const moved = sample.map(r => ({ ...r, inflation_ytd: r.original, ma3: 1, diff12_pp: 0 }));
  assert.equal(historicalContext(moved, 433, "inflation_ytd", "5").n, 5);
  for (const code of [21082, 21083, 21084]) {
    assert.equal(historicalContext(moved, code, "original").n, 12);
    assert.equal(historicalContext(moved, code, "ma3").first.date, "2025-03-01");
    assert.equal(historicalContext(moved, code, "diff12_pp").percentile, null);
    assert.equal(historicalContext(moved.slice(0, 132), code, "original").n, 120);
  }
});

test("IPCA encadeado exclui inflação do mês inicial, respeita deflação e falha sem mês intermediário", () => {
  const prices = sequence("2023-01-01", [4, 10, -5]);
  const factors = priceFactors(prices, "2023-03-01");
  assert.equal(factors.get("2023-03-01"), 1);
  assert.ok(Math.abs(factors.get("2023-01-01") - 1.045) < 1e-12);
  const fiscal = prices.map(({date}, i) => ({date, primary: [-100, 0, null][i]}));
  const deflated = moneyRows(fiscal, factors, "primary");
  assert.ok(Math.abs(deflated[0].real + 104.5) < 1e-10);
  assert.equal(deflated[1].real, 0);
  assert.equal(deflated[2].real, null);
  for (const rates of [[prices[0], prices[2]], sequence("2023-01-01", [4, null, 0]),
    sequence("2023-01-01", [4, -100, 0])])
    assert.equal(priceFactors(rates, "2023-03-01").size, 0);
});

test("Medidas anuais exigem mês exato, evitam base zero e preservam saldos com sinal", () => {
  const raw = sequence("2023-01-01", [0, -5, 20, 2, 4, 25], 1)
    .map(({date, original}, i) => ({date: i < 3 ? date : monthDate(monthNumber(date) + 9), expense: original}));
  const factors = new Map(raw.map(r => [r.date, 1]));
  const comparison = moneyRows(raw, factors, "expense");
  assert.deepEqual(comparison.slice(-3).map(r => r.real_growth), [null, null, 25]);
  assert.equal(comparison[4].real_difference, 9);
  assert.equal(moneyRows(raw.slice(1), factors, "expense")[2].real_difference, null);
});

test("A correção de todas as séries elegíveis coincide com a do pipeline e cobre as rubricas do Tesouro", () => {
  const factors = priceFactors(rows(433), data.manifest.price_base_month);
  assert.ok(factors.size);
  const codes = data.catalog.filter(supportsMoney).map(s => s.code);
  assert.ok(codes.includes(20539) && !codes.includes(24382) && !codes.includes(3698));
  for (const code of codes) {
    const records = moneyRows(rows(code), factors);
    assert.ok(records.length > 12);
    for (const r of records) {
      if (r.nominal === null) continue;
      assert.ok(Math.abs(r.real - r.nominal * factors.get(r.date)) < 1e-6, code + " " + r.date);
    }
  }
  for (const field of Object.keys(accounts)) {
    const entries = moneyRows(data.treasury.rows, factors, field);
    assert.ok(entries.length > 12 && entries.some(r => Number.isFinite(r.real_difference)));
  }
});

test("O compartilhamento preserva contexto, medida e datas e descarta janelas estranhas", () => {
  for (const [page, state] of [
    ["comparison", {"comparison-view": "money", "money-code": "primary", "money-metric": "difference", moneystart: "2021-03-01"}],
    ["overview", {"overview-window": "all"}],
    ["explorer", {"explorer-window": "5", "explorer-code": "22109"}],
  ]) assert.deepEqual(readShare(shareHash(page, state)), {page, state});
  assert.equal(shareHash("overview", {"overview-window": "10"}), "#overview");
  assert.equal(shareHash("explorer", {"explorer-window": "-1"}), "#explorer");
});
