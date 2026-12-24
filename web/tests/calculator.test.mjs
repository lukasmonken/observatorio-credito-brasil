import test from "node:test";
import assert from "node:assert/strict";
import { correct, monthlyRates, parseMoney } from "../src/calculator.js";
import { inflationHistory } from "../src/inflation-history.js";

const factor = (code, start, end, current = []) => 1 + correct(1, monthlyRates(code, current), start, end).at(-1).accumulated / 100;

test("valores em formato brasileiro e entradas inválidas", () => {
  for (const [text, value] of [["1.500,50", 1500.5], ["1500,50", 1500.5], ["1500.50", 1500.5], ["1.500", 1500], ["R$ 2.000.000", 2e6], ["10", 10]])
    assert.equal(parseMoney(text), value, text);
  for (const text of ["", "0", "-5", "abc", "1,2,3", "1.2.3", "9".repeat(14), null, "1e5"]) assert.equal(parseMoney(text), null, String(text));
});

test("histórico reproduz os acumulados anuais oficiais", () => {
  for (const values of Object.values(inflationHistory)) assert.equal(values.length, 186);
  for (const [code, year, expected] of [[433, 1995, 22.41], [433, 2002, 12.53], [433, 2008, 5.9], [188, 1995, 21.98],
    [188, 2002, 14.74], [189, 1999, 20.1], [189, 2009, -1.71]])
    assert.equal((100 * (factor(code, year + "-01-01", year + "-12-01") - 1)).toFixed(2), expected.toFixed(2), code + " " + year);
});

test("meses inicial e final entram no cálculo, na passagem para a coleta atual", () => {
  // Calculadora do Cidadão, 12/2009 a 01/2010: IPCA 1,0112278 e INPC 1,0112211.
  for (const [code, january, expected] of [[433, 0.75, 1.0112278], [188, 0.88, 1.0112211]])
    assert.equal(factor(code, "2009-12-01", "2010-01-01", [{ date: "2010-01-01", original: january }]).toFixed(7), expected.toFixed(7));
  assert.equal(correct(100, monthlyRates(433, []), "2009-12-01", "2009-12-01").length, 1);
});

test("lacuna interrompe a série em vez de virar zero", () => {
  const rows = [{ date: "2009-12-01", original: 99 }, { date: "2010-01-01", original: 1 }, { date: "2010-03-01", original: 1 }];
  assert.equal(monthlyRates(433, rows).at(-1).date, "2010-01-01");
  assert.notEqual(monthlyRates(433, rows).at(-2).rate, 99);
  assert.equal(monthlyRates(433, [{ date: "2010-01-01", original: null }]).at(-1).date, "2009-12-01");
});
