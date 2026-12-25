import test from "node:test";
import assert from "node:assert/strict";
import { contractor, dismissal, employee, employeeInss, incomeTax, matchingValue } from "../src/work.js";
import { rulesFor, tables } from "../src/work-tables.js";
import { readShare } from "../src/share.js";

const rules = rulesFor(2026), near = (a, b) => assert.ok(Math.abs(a - b) < 0.011, a + " ≠ " + b);

test("descontos e totais iguais aos do cálculo independente", () => {
  for (const [salary, inss, tax, total] of [[1621, 121.57, 0, 1809.44], [3000, 248.6, 0, 3320.68], [5000, 501.51, 0, 5384.62],
    [6000, 641.51, 385.1, 6010.1], [12000, 988.09, 2119.54, 10941.73]]) {
    near(employeeInss(salary, rules), inss);
    near(incomeTax(salary, employeeInss(salary, rules), rules), tax);
    near(employee(salary, 0, rules).total, total);
  }
  for (const [args, total] of [[[2000, "mei", 30, 0], 1747.28], [[10000, "three", 30, 200], 8134.33], [[10000, "five", 0, 200], 8071.69], [[40000, "three", 30, 500], 30096.14]])
    near(contractor(...args, rules).total, total);
});

test("as faixas não têm degraus", () => {
  for (const year of Object.keys(tables)) {
    const r = tables[year];
    for (const rows of [r.simples.three, r.simples.five, r.income.slice(0, -1)]) for (let i = 1; i < rows.length; i++) {
      const [limit, rate, deduct] = rows[i - 1], [, next, more] = rows[i];
      assert.ok(Math.abs((limit * rate / 100 - deduct) - (limit * next / 100 - more)) < 0.02, year + " " + limit);
    }
    assert.ok(Math.abs(r.relief.base - r.relief.slope * r.relief.full - r.relief.amount) < 0.02);
    assert.ok(Math.abs(r.relief.base - r.relief.slope * r.relief.end) < 0.02);
    const { first, second, cap } = r.unemployment;
    assert.ok(Math.abs(first * 0.8 + (second - first) * 0.5 - cap) < 0.02);
  }
});

test("valor de empate, limite do MEI e demissão", () => {
  for (const type of ["mei", "three", "five"]) {
    const target = employee(4000, 600, rules).total;
    near(contractor(matchingValue(target, type, 30, 0, rules), type, 30, 0, rules).total, target);
  }
  assert.equal(matchingValue(20000, "mei", 0, 0, rules), null);
  assert.equal(matchingValue(90000, "three", 0, 0, rules), null);
  assert.equal(contractor(6750, "mei", 0, 0, rules).allowed, true);
  assert.equal(contractor(6751, "mei", 0, 0, rules).allowed, false);
  const out = dismissal(3000, 2, rules);
  near(out.fine, 2560); near(out.notice, 3600); near(out.instalment, 2166.65); assert.equal(out.count, 5);
  assert.deepEqual([dismissal(1621, 1, rules).instalment, dismissal(1621, 1, rules).count], [1621, 4]);
  near(dismissal(9000, 30, rules).instalment, 2518.65); assert.equal(dismissal(9000, 30, rules).days, 90);
});

test("regras mudam com o ano e links são validados", () => {
  assert.deepEqual([2026, 2027, 2028].map(y => [rulesFor(y).minimum, rulesFor(y).late]), [[1621, false], [1743, false], [1743, true]]);
  assert.equal(rulesFor(2027).mei.limit, 110000);
  assert.deepEqual(readShare("#labor?v=1&work-salary=2.500&work-value=%3Cb%3E").state, { "work-salary": "2.500" });
});
