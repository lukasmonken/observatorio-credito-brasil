import test from "node:test";
import assert from "node:assert/strict";
import { schedule } from "../src/loan.js";
import { average, growth, savingPlan } from "../src/goal.js";
import { prepay } from "../src/prepay.js";
import { readShare } from "../src/share.js";

test("quitação confere com a Calculadora do Cidadão, salvo o arredondamento dela", () => {
  for (const [payment, rate, left, official] of [[500, 2, 24, 9456.95], [500, 2, 18, 7496], [1580.74, 1.85, 48, 50000.13], [350, 6.5, 10, 2516.09]])
    assert.ok(Math.abs(prepay(payment, rate, left, left).today - official) < 0.07, String(payment));
});

test("quitar custa o saldo devedor e antecipar em partes não muda o total", () => {
  const plan = schedule(10000, 2.5, 36), payment = plan[0].payment;
  for (const paid of [6, 20, 35]) assert.ok(Math.abs(prepay(payment, 2.5, 36 - paid, 36 - paid).today - plan[paid - 1].balance) < 1e-6);
  const parts = prepay(payment, 2.5, 36, 10).today + prepay(payment, 2.5, 26, 26).today;
  assert.ok(Math.abs(parts - 10000) < 1e-6);
  const one = prepay(100, 1, 12, 1);
  assert.ok(Math.abs(one.today - 100 / 1.01 ** 12) < 1e-9 && Math.abs(one.saved + one.today - 100) < 1e-9);
});

test("depósito mensal igual ao da Calculadora do Cidadão", () => {
  for (const [goal, rate, months, official] of [[10000, 0.65, 24, 383.87], [50000, 1.05, 60, 596.18], [8500, 0.85, 6, 1375.17]])
    assert.equal(savingPlan(goal, 0, months, rate).deposit.toFixed(2), official.toFixed(2));
  assert.equal(savingPlan(1200, 0, 12, 0).deposit, 100);
});

test("o plano chega à meta com imposto e valor já guardado", () => {
  for (const months of [6, 24, 240]) {
    const plan = savingPlan(100000, 5000, months, 1, true);
    assert.ok(Math.abs(plan.value - 100000) < 1e-6);
    assert.equal(plan.rows.length, months + 1);
    assert.ok(plan.deposit > savingPlan(100000, 5000, months, 1).deposit);
  }
  const enough = savingPlan(1000, 2000, 12, 1);
  assert.equal(enough.deposit, 0);
  assert.ok(enough.value > 2000);
});

test("imposto por prazo e taxa média", () => {
  for (const [months, tax] of [[5, 0.225], [6, 0.2], [11, 0.2], [12, 0.175], [23, 0.175], [24, 0.15]])
    assert.ok(Math.abs(growth(1, months, true) - (1 + (1.01 ** months - 1) * (1 - tax))) < 1e-12, String(months));
  assert.ok(Math.abs(average([1, 1, 1]) - 1) < 1e-12);
  assert.ok(Math.abs((1 + average([0, 2]) / 100) ** 2 - 1.02) < 1e-12);
});

test("links recusam valores fora do formato", () => {
  const read = hash => readShare(hash).state;
  assert.deepEqual(read("#ifdata?v=1&prepay-rate=1%2C5&prepay-payment=%3Cb%3E"), { "prepay-rate": "1,5" });
  assert.deepEqual(read("#inflation?v=1&goal-value=5.000&goal-initial=abc"), { "goal-value": "5.000" });
});
