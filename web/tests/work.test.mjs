import test from "node:test";
import assert from "node:assert/strict";
import { contractor, dismissal, employee, employeeInss, incomeTax, matchingValue } from "../src/work.js";
import { adjust, rulesFor, yearInflation } from "../src/work-tables.js";
import { readShare } from "../src/share.js";

const flat = (year, months) => Array.from({ length: months }, (_, i) => ({ date: year + Math.floor(i / 12) + "-" + String(i % 12 + 1).padStart(2, "0") + "-01", rate: 0.4 }));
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
  for (const year of [2026, 2030]) {
    const r = rulesFor(year, flat(2026, 48), []);
    for (const rows of [r.simples.three, r.simples.five, r.income.slice(0, -1)]) for (let i = 1; i < rows.length; i++) {
      const [limit, rate, deduct] = rows[i - 1], [, next, more] = rows[i];
      assert.ok(Math.abs((limit * rate / 100 - deduct) - (limit * next / 100 - more)) < 0.02, year + " " + limit);
    }
    assert.ok(Math.abs(r.relief.base - r.relief.slope * r.relief.full - r.relief.amount) < 0.02);
    assert.ok(Math.abs(r.relief.base - r.relief.slope * r.relief.end) < 0.02);
    const { first, second, cap } = r.unemployment;
    assert.ok(Math.abs(first * 0.8 + (second - first) * 0.5 - cap) < 0.03);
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

test("INPC do ano anterior reproduz as tabelas oficiais", () => {
  const official = [[2021, null, "2203.48 3305.22 6433.57"], [2022, 10.16, "2427.35 3641.03 7087.22"], [2023, 5.93, "2571.29 3856.94 7507.49", "1968.36 3280.93 2230.97"],
    [2024, 3.71, "2666.68 4000.03 7786.02", "2041.39 3402.65 2313.74"], [2025, 4.77, "2793.88 4190.83 8157.41", "2138.76 3564.96 2424.11"],
    [2026, 3.9, "2902.84 4354.27 8475.55", "2222.17 3703.99 2518.65"]];
  const parse = text => (text ?? "0 0 0").split(" ").map(Number);
  official.slice(1).forEach(([year, inflation, inss, benefit], i) => {
    const [first, second, cap] = parse(official[i][3]);
    const got = adjust({ inss: [[1, 7.5], ...parse(official[i][2]).map(v => [v, 1])], unemployment: { first, second, cap } }, inflation, 1621);
    assert.deepEqual(got.inss.slice(1).map(r => r[0]), parse(inss), String(year));
    if (official[i][3]) assert.deepEqual(Object.values(got.unemployment), parse(benefit), String(year));
  });
  // INPC de 2025, mês a mês, no Banco Central.
  const inpc = [0.0, 1.48, 0.51, 0.48, 0.35, 0.23, 0.21, -0.21, 0.52, 0.03, 0.03, 0.21].map((rate, i) => ({ date: "2025-" + String(i + 1).padStart(2, "0") + "-01", rate }));
  assert.equal(yearInflation(inpc, 2025), 3.9);
  assert.equal(yearInflation(inpc.slice(1), 2025), null);
});

test("cada ano usa a coleta, o decreto ou avisa", () => {
  const early = rulesFor(2027);
  assert.deepEqual([early.minimum, early.mei.limit, early.pending, early.inss], [1743, 110000, ["INSS", "seguro-desemprego"], rules.inss]);
  const later = rulesFor(2027, flat(2026, 12), [["2026-12-01", 1621], ["2027-01-01", 1745]]);
  assert.deepEqual([later.minimum, later.inss[0][0], later.pending, later.lawsOld], [1745, 1745, [], false]);
  assert.ok(later.inss[3][0] > 8475.55 && later.unemployment.cap > 2518.65);
  const unknown = rulesFor(2028, flat(2026, 24));
  assert.deepEqual([unknown.minimum, unknown.mei.limit, unknown.pending, unknown.lawsOld], [1743, 140000, ["salário mínimo"], true]);
  assert.deepEqual(readShare("#labor?v=1&work-salary=2.500&work-value=%3Cb%3E").state, { "work-salary": "2.500" });
});
