import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { common, feeSummary } from "../src/bank-fees.js";

const base = JSON.parse(readFileSync(new URL("../../data/extensions/bank_fees.json", import.meta.url)));

test("Resumo separa quem declara zero e usa a mediana de quem cobra", () => {
  assert.deepEqual(feeSummary([["a", 0], ["b", 10], ["c", 20], ["d", 30], ["e", 18000]]), { total: 5, free: 1, middle: 25, low: 17.5, high: 4522.5 });
  assert.deepEqual(feeSummary([["a", 0]]), { total: 1, free: 1, middle: null, low: null, high: null });
});

test("Serviços da tela existem na fonte e começam pelos pacotes", () => {
  assert.equal([...common.keys()][0], "1501");
  assert.ok([...common.keys()].every(code => base.fees[code]?.length));
});
