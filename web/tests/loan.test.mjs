import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { installment, loanTypes, parseRate, schedule } from "../src/loan.js";
import { readShare } from "../src/share.js";

test("parcela igual à da Calculadora do Cidadão", () => {
  for (const [value, rate, months, expected] of [[10000, 2, 24, 528.71], [50000, 1.85, 48, 1580.74], [1000, 13.01, 12, 169.06], [35000, 3.42, 96, 1246.39]])
    assert.equal(installment(value, rate, months).toFixed(2), expected.toFixed(2));
  assert.equal(installment(1200, 0, 12), 100);
});

test("as parcelas quitam a dívida e separam juros", () => {
  for (const rate of [0, 0.02, 2, 21.63]) {
    const plan = schedule(10000, rate, 96), sum = key => plan.reduce((s, r) => s + r[key], 0);
    assert.equal(plan.length, 96);
    assert.equal(plan.at(-1).balance, 0);
    assert.ok(Math.abs(sum("principal") - 10000) < 1e-3, String(rate));
    assert.ok(Math.abs(sum("interest") + 10000 - sum("payment")) < 1e-3);
    assert.ok(plan.every(r => r.balance >= 0));
  }
});

test("taxa da proposta aceita vírgula e recusa valor impossível", () => {
  for (const [text, rate] of [["2,49", 2.49], ["2.49", 2.49], ["1,8%", 1.8], ["3", 3], ["2,", 2]]) assert.equal(parseRate(text), rate, text);
  for (const text of ["", "0", "-1", "abc", "51", "100", "1,2,3"]) assert.equal(parseRate(text), null, text);
});

test("todas as modalidades existem na base e não são pós-fixadas", () => {
  const { products } = JSON.parse(readFileSync(new URL("../../data/extensions/bank_rates.json", import.meta.url)));
  for (const id of Object.keys(loanTypes)) assert.match(products.find(p => p.id === id).official, /Prefixado$/);
});

test("link recusa valores fora do formato", () => {
  const read = query => readShare("#ifdata?v=1&" + query).state;
  assert.equal(read("loan-rate=2%2C49")["loan-rate"], "2,49");
  assert.equal(read("loan-rate=%3Cb%3E")["loan-rate"], undefined);
  assert.equal(read("loan-value=abc")["loan-value"], undefined);
});
