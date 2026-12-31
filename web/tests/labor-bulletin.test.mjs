import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { indexRows } from "../src/bulletin-data.js";
import { buildLabor, laborEditions, laborStates } from "../src/labor-bulletin.js";
import { laborHtml } from "../src/labor-pdf.js";
import { monthDate, monthNumber } from "../src/model.js";
import { readShare } from "../src/share.js";
import { latestQuarter, portraitRows } from "../src/state-portrait.js";

const read = name => JSON.parse(readFileSync(new URL("../generated/" + name, import.meta.url)));
const config = read("site.json"), site = read(config.data), index = indexRows(site.rows), months = laborEditions(site.rows), load = id => read(config.extensions[id].file);
const base = { jobs: load("jobs"), informality: load("informality"), wages: load("state_income"), minimum: load("minimum_wage"), regional: site.regional_labor };
const back = (date, n) => monthDate(monthNumber(date) - n), near = (a, b, limit = 1e-9) => assert.ok(Math.abs(a - b) <= limit, a + " " + b);
const html = b => laborHtml(b, { asOf: "2026-12-31", font: "" }), broken = /undefined|NaN|null|Infinity|\[object/;
const line = (b, name) => b.survey.find(r => r.name.startsWith(name));
// Troca valores de uma série sem mexer na base.
const changed = (code, values) => { const map = new Map(index), rows = new Map(index.get(code)); for (const [date, original] of values) rows.set(date, { ...rows.get(date), original }); return map.set(code, rows); };

test("Cada edição repete a base e compara trimestres sem meses repetidos", () => {
  assert.equal(months.length, 12);
  for (const month of months) {
    const b = buildLabor(index, base, month);
    for (const [name, code] of [["Desocupação", 24369], ["Pessoas ocupadas", 24379], ["Pessoas desocupadas", 24380], ["Rendimento", 24382]]) {
      const { values, date, moved } = line(b, name), now = index.get(code).get(date);
      assert.ok(date <= month && (date === month || line(b, name).name.includes("(até ")));
      assert.deepEqual(values, [0, 3, 12].map(n => index.get(code).get(back(date, n)).original));
      near(moved, code === 24369 ? now.diff12_pp : now.yoy_pct);
    }
    // Toda edição informa a que preços está o rendimento: mês central do último trimestre publicado, e não o da edição.
    const paid = back([...index.get(24382).values()].filter(r => Number.isFinite(r.original)).map(r => r.date).sort().at(-1), 1), prices = paid.slice(5, 7) + "/" + paid.slice(0, 4);
    assert.ok(b.facts.some(f => f.startsWith("O rendimento médio do trabalho principal") && f.includes(", em reais de " + prices + ",")));
    assert.ok(html(b).includes("trabalho principal, em reais de " + prices + "."));
    const i = base.jobs.dates.indexOf(b.formal.date), stock = base.jobs.series[28763], [now, year, twelve, total] = b.formal.lines.map(r => r.now);
    assert.deepEqual([now, twelve, total], [stock[i] - stock[i - 1], stock[i] - stock[i - 12], stock[i]]);
    assert.equal(year, b.formal.months.slice(0, Number(b.formal.date.slice(5, 7))).reduce((t, r) => t + r.month, 0));
    assert.ok(b.formal.date <= month && b.formal.sectors.length === 7 && b.formal.activities.length === 11 && b.formal.months.length === 13);
    near(b.formal.sectors.reduce((t, r) => t + r.stock, 0), total, 1000);
    assert.equal(b.states.states.length, 27);
    assert.ok(back(b.states.quarter.slice(0, 4) + "-" + String(3 * b.states.quarter.slice(-1)).padStart(2, "0") + "-01", 0) <= month);
    assert.equal(b.wage.raises.length, 5);
    // O salário vigente é o do último reajuste. Se essa base ou o INPC atrasar, o ganho fica vazio.
    const paidNow = base.minimum.dates.includes(month);
    assert.equal(b.wage.now, paidNow ? b.wage.raises[0].wage : null);
    assert.ok(b.wage.power.every(r => r.gain === null || paidNow && Number.isFinite(r.gain)));
    if (paidNow && index.get(188).get(back(month, 1))) assert.ok(b.wage.power.every(r => Number.isFinite(r.gain)));
    assert.equal(b.charts.length, 6);
    assert.ok(b.charts.every(c => Number.isFinite(c.points[0].value) && c.points.length <= 121));
    for (const { title, points } of b.charts) {
      const { date } = points.findLast(p => Number.isFinite(p.value));
      assert.equal(title.includes(` até ${date.slice(5, 7)}/${date.slice(0, 4)}`), date < month, title);
    }
    assert.ok(b.facts.length === 6 && !broken.test(html(b)), month);
  }
});

test("Os estados repetem o retrato do estado", () => {
  const { quarter, brazil, states } = laborStates(base, months[0]), old = { credit: load("credit_states"), income: base.wages, informality: base.informality, labor: base.regional };
  if (latestQuarter(old) !== quarter) return;
  const portrait = portraitRows(old, quarter);
  for (const [mine, other] of [[brazil, portrait.brazil], ...states.map(s => [s, portrait.states.find(p => p.name === s.name)])]) {
    assert.deepEqual([mine.jobless, mine.informal, mine.income], [other.unemployment, other.informality, other.income], mine.name);
    near(mine.income_change, other.income_change);
    near(mine.jobless - mine.jobless_before, other.unemployment_change, 1e-9);
  }
});

test("Quando a desocupação de um ano antes sai da base dos estados, o PDF avisa", () => {
  const [month] = months, { quarter } = laborStates(base, month), old = Number(quarter.slice(0, 4)) - 1 + "0" + quarter.slice(-1);
  const regional = base.regional.map(r => ({ ...r, rates: Object.fromEntries(Object.entries(r.rates).filter(([q]) => q > old)) })), short = buildLabor(index, { ...base, regional }, month), warning = /não tem mais a de um ano antes/;
  assert.equal(short.states.quarter, quarter);
  assert.ok(short.states.states.every(s => s.jobless_before === null && Number.isFinite(s.jobless) && Number.isFinite(s.income_change)));
  assert.match(html(short), warning);
  assert.ok(!broken.test(html(short)));
  const full = base.regional.map(r => ({ ...r, rates: { [old]: 5, ...r.rates } }));
  assert.doesNotMatch(html(buildLabor(index, { ...base, regional: full }, month)), warning);
});

test("As frases seguem o sinal, e a variação que arredonda para zero não vira alta", () => {
  const [month] = months, before = index.get(24382).get(back(month, 12)).original;
  const pay = value => buildLabor(changed(24382, [[month, value]]), base, month).facts.find(f => f.startsWith("O rendimento"));
  assert.match(pay(before * 1.05), /, alta de 5,0% em um ano, já descontada a inflação\.$/);
  assert.match(pay(before * 0.95), /, queda de 5,0% em um ano/);
  assert.match(pay(before * 1.0002), /, sem variação em um ano, já descontada a inflação\.$/);
  const i = base.jobs.dates.findLastIndex(d => d <= month), stock = [...base.jobs.series[28763]];
  const saldo = v => { stock[i] = stock[i - 1] + v; return buildLabor(index, { ...base, jobs: { ...base.jobs, series: { ...base.jobs.series, 28763: stock } } }, month).facts.find(f => f.startsWith("O emprego")); };
  assert.match(saldo(1500), /^O emprego com carteira teve saldo positivo de 1\.500 vagas/);
  assert.match(saldo(-1500), /^O emprego com carteira teve saldo negativo de 1\.500 vagas/);
  assert.match(saldo(0), /^O emprego com carteira teve saldo de 0 vagas/);
  // Dois estados com a mesma taxa aparecem juntos.
  const regional = base.regional.map(r => ["Acre", "Bahia"].includes(r.name) ? { ...r, rates: Object.fromEntries(Object.keys(r.rates).map(q => [q, 30])) } : r);
  assert.match(buildLabor(index, { ...base, regional }, month).facts.at(-1), /a 30,0% \(Acre e Bahia\)\.$/);
});

test("Dado ausente vira traço, e fonte atrasada avisa até quando vai", () => {
  const month = months.find(m => base.informality.dates.includes(m)), late = back(month, 1), cut = base.informality.dates.indexOf(month);
  const rates = { ...base.informality.series.rates, informality: base.informality.series.rates.informality.map((v, i) => i === cut ? null : v) };
  const b = buildLabor(index, { ...base, informality: { ...base.informality, series: { ...base.informality.series, rates } } }, month), row = b.survey[3];
  assert.equal(row.name, `Informalidade (até ${late.slice(5, 7)}/${late.slice(0, 4)})`);
  assert.equal(row.values[2], rates.informality[cut - 13]);
  assert.match(b.facts[3], / até [a-zç]+ de \d{4}, ante /);
  const empty = buildLabor(changed(24382, [...index.get(24382).keys()].map(d => [d, null])), { ...base, regional: [] }, month);
  assert.deepEqual([line(empty, "Rendimento").value, line(empty, "Rendimento").change, empty.states], ["—", "—", null]);
  assert.ok(empty.facts.length === 4 && !broken.test(html(empty)));
  // Emprego com carteira um mês atrás do IBGE.
  const n = base.jobs.dates.indexOf(month), jobs = n < 0 ? base.jobs : { ...base.jobs, dates: base.jobs.dates.slice(0, n), series: Object.fromEntries(Object.entries(base.jobs.series).map(([k, v]) => [k, v.slice(0, n)])) };
  const behind = buildLabor(index, { ...base, jobs }, month);
  assert.equal(behind.formal.date, jobs.dates.at(-1));
  assert.ok(!broken.test(html(behind)));
});

test("O link guarda a edição do boletim de trabalho", () => {
  const { state } = readShare("#bulletin?v=1&bulletin-view=trabalho&bulletin-labor=" + months[2]);
  assert.deepEqual([state["bulletin-view"], state["bulletin-labor"]], ["trabalho", months[2]]);
});
