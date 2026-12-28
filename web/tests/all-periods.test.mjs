import assert from "node:assert/strict";
import test from "node:test";
import { downturns, missingNotes, periodSummary, terms } from "../src/all-periods.js";
import { availableGovernments, governments } from "../src/periods.js";
import { monthDate, monthNumber } from "../src/model.js";
import { readShare } from "../src/share.js";

const range = (start, end) => ({ name: "Período", start: start + "-01", end: end + "-01" });
const series = (code, values, start, step = 1) => ({ catalog: [{ code, name: "Indicador", unit: "%" }],
  rows: values.map((original, i) => ({ code, original, date: monthDate(monthNumber(start) + i * step) })) });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + " ≠ " + b);

test("Datas de posse e meses usados combinam e não se sobrepõem", () => {
  const list = [...governments].reverse();
  assert.deepEqual(Object.keys(terms), list.map(g => g.id));
  list.forEach((g, i) => {
    const [from, to] = terms[g.id];
    // Um governo termina no dia em que o seguinte começa.
    if (i) assert.equal(terms[list[i - 1].id][1], from);
    if (to) assert.ok(monthDate(monthNumber(g.end) + 1) <= to, g.id);
    if (i) assert.ok(list[i - 1].end < g.start);
  });
  assert.deepEqual(downturns.map(d => [d.name, d.start, d.end]), [["Recessão de 2014 a 2016", "2014-04-01", "2016-12-01"], ["Recessão de 2020", "2020-01-01", "2020-06-01"]]);
});

test("Acumulado e taxa por ano conferem com contas feitas à mão", () => {
  const r = periodSummary(series(433, Array(24).fill(1), "2020-01"), 433, range("2020-01", "2021-12"));
  near(r.total, 100 * (1.01 ** 24 - 1));
  near(r.yearly, 100 * (1.01 ** 12 - 1));
  assert.equal(periodSummary(series(433, Array(6).fill(1), "2020-01"), 433, range("2020-01", "2020-06")).yearly, null);
  // PIB de 100 para 121 em oito trimestres: 10% por ano.
  const gdp = periodSummary(series(22109, [100, 101, 102, 103, 104, 105, 106, 107, 121], "2019-10", 3), 22109, range("2020-01", "2021-12"));
  near(gdp.total, 21);
  near(gdp.yearly, 10);
  assert.equal(gdp.months, 24);
});

test("Início, fim e média usam só o período, e a falta de dados não vira número", () => {
  const data = series(13762, [50, 60, 80, 90], "2020-01");
  const r = periodSummary(data, 13762, range("2020-02", "2020-03"));
  assert.deepEqual([r.first, r.last, r.mean, r.months], [60, 80, 70, 2]);
  assert.ok(periodSummary(data, 13762, range("2019-11", "2020-03")).error);
  assert.equal(readShare("#comparison?v=1&comparison-view=periods&period-view=crises&period-code=22109").state["period-view"], "crises");
  assert.equal(readShare("#comparison?v=1&comparison-view=periods&period-view=outra").state["period-view"], undefined);
});

test("Um mandato novo sem dados não é confundido com o começo da base", () => {
  // IPCA já tem janeiro de 2027. A desocupação só fecha o primeiro trimestre móvel do mandato em março.
  const early = series(24369, Array(178).fill(8), "2012-03"), prices = series(433, Array(193).fill(1), "2011-01");
  const data = { catalog: [...early.catalog, ...prices.catalog], rows: [...early.rows, ...prices.rows] };
  const list = availableGovernments(data.rows).reverse(), notes = code => missingNotes(list.map(p => ({ open: p.open, ...periodSummary(data, code, p) })), "03/2012");
  assert.equal(list.at(-1).id, "mandato-2027");
  assert.deepEqual(notes(24369), ["Dilma I: sem todos os dados na base, que começa em 03/2012.", "Mandato iniciado em 2027: ainda sem dados suficientes deste indicador."]);
  assert.deepEqual(notes(433), []);
});
