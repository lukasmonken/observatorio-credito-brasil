import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { currencies, exchange, monthsBefore, quoteDay } from "../src/exchange.js";
import { readable } from "../src/model.js";
import { readShare, shareHash } from "../src/share.js";

const base = JSON.parse(readFileSync(new URL("../../data/extensions/exchange_rates.json", import.meta.url), "utf8"));

test("dia sem cotação usa o dia útil anterior", () => {
  const dates = ["2025-01-02", "2025-01-03", "2025-01-06"];
  assert.deepEqual(["2025-01-01", "2025-01-02", "2025-01-05", "2025-01-06", "2026-01-01"].map(d => quoteDay(dates, d)), [-1, 0, 1, 2, 2]);
  assert.equal(base.dates[quoteDay(base.dates, "2025-12-25")], "2025-12-24");
});

test("meses antes respeita o fim do mês e a virada do ano", () => {
  assert.deepEqual([["2025-03-31", 1], ["2024-03-31", 1], ["2025-01-15", 1], ["2024-02-29", 12], ["2025-12-24", 240]].map(a => monthsBefore(...a)),
    ["2025-02-28", "2024-02-29", "2024-12-15", "2023-02-28", "2005-12-24"]);
});

test("converte pela cotação publicada, inclusive entre moedas estrangeiras", () => {
  const i = base.dates.indexOf("2025-12-31");
  assert.equal(exchange(base, "USD", "BRL", i), 5.5024);
  assert.equal(exchange(base, "BRL", "USD", i), 1 / 5.5024);
  assert.equal(exchange(base, "EUR", "USD", i), 6.4692 / 5.5024);
  assert.deepEqual([...currencies.keys()].sort(), ["BRL", ...Object.keys(base.codes)].sort());
});

test("cotações têm quatro casas e o preço por metro continua igual", () => {
  assert.deepEqual([readable(5.6635, "R$/US$"), readable(6.0622, "R$/€"), readable(1.17571, "US$/€")], ["R$ 5,6635", "R$ 6,0622", "US$ 1,1757"]);
  assert.equal(readable(9000, "R$/m²"), "9.000,00 R$/m²");
});

test("link guarda uma data válida e recusa as outras", () => {
  const state = { "external-view": "exchange", "fx-value": "50,00", "fx-from": "EUR", "fx-to": "BRL", "fx-date": "2020-05-15" };
  assert.deepEqual(readShare(shareHash("external", state)).state, state);
  assert.equal(readShare("#external?v=1&fx-date=2020-02-31").state["fx-date"], undefined);
});
