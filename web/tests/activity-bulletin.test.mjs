import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accumulatedGrowth, activityEditions, buildActivity } from "../src/activity-bulletin.js";
import { activityHtml } from "../src/activity-pdf.js";
import { indexRows } from "../src/bulletin-data.js";
import { monthDate, monthNumber } from "../src/model.js";
import { readShare } from "../src/share.js";

const read = name => JSON.parse(readFileSync(new URL("../generated/" + name, import.meta.url)));
const config = read("site.json"), site = read(config.data), index = indexRows(site.rows), months = activityEditions(site.rows);
const states = { retail: read(config.extensions.state_retail.file), states: read(config.extensions.state_gdp.file) };
const near = (a, b, limit = 1e-9) => assert.ok(Math.abs(a - b) <= limit, a + " " + b);

test("Cada edição repete as variações da base e não tem texto quebrado", () => {
  assert.equal(months.length, 12);
  for (const month of months) {
    const bulletin = buildActivity(index, states, month), [now] = bulletin.quarters;
    assert.equal(bulletin.quarters.length, 9);
    assert.ok(monthNumber(now.date) + 2 <= monthNumber(month) && monthNumber(month) - monthNumber(now.date) <= 7, month + " " + now.date);
    near(now.annual, index.get(22099).get(now.date).yoy_pct);
    near(now.change, index.get(22109).get(now.date).qoq_pct);
    for (const r of [...bulletin.indicators, ...bulletin.parts.flatMap(p => p.rows)]) near(r.annual, index.get(r.code).get(r.date).yoy_pct);
    for (const r of bulletin.parts.flatMap(p => p.rows)) assert.ok(r.quarters.length === 5 && r.quarters.at(-1) === r.annual);
    // O comércio do Banco Central e o do IBGE por estado são a mesma pesquisa.
    const trade = bulletin.indicators.find(r => r.code === 1455);
    if (trade.date === bulletin.shops.date) near(trade.twelve, bulletin.shops.brazil.twelve, 0.05);
    assert.equal(bulletin.shops.states.length, 27);
    near(bulletin.produced.states.reduce((t, s) => t + s.share, 0), 100, 1e-6);
    assert.ok(bulletin.produced.year < Number(month.slice(0, 4)));
    assert.ok(bulletin.charts.length === 6 && bulletin.charts.every(c => c.points.every(p => p.value === null || Number.isFinite(p.value)) && Number.isFinite(c.points.at(-1).value)));
    assert.equal(bulletin.charts[0].points.at(-1).value, now.twelve);
    assert.ok(!/undefined|NaN|null|Infinity/.test(activityHtml(bulletin, { asOf: "2026-12-31", font: "" })), month);
  }
});

test("Taxa acumulada compara as médias e fica vazia sem o período completo", () => {
  const date = i => monthDate(monthNumber("2024-01-01") + i), series = new Map(Array.from({ length: 24 }, (_, i) => [date(i), { original: i < 12 ? 100 : i < 18 ? 110 : 90 }]));
  near(accumulatedGrowth(series, date(23), 12, 1), 0);
  near(accumulatedGrowth(series, date(20), 9, 1), 100 * (930 / 900 - 1));
  near(accumulatedGrowth(series, date(21), 1, 3), -10);
  assert.equal(accumulatedGrowth(series, date(22), 12, 1), null);
  series.delete(date(3));
  assert.equal(accumulatedGrowth(series, date(23), 12, 1), null);
  assert.equal(accumulatedGrowth(undefined, date(23), 12, 1), null);
});

test("Indicador atrasado avisa até quando vai, e as frases seguem o sinal", () => {
  const [month] = months, late = indexRows(site.rows.filter(r => !(r.code === 23982 && r.date === month)));
  assert.match(buildActivity(late, states, month).indicators.at(-1).name, /^Serviços \(até \d{2}\/\d{4}\)$/);
  const quarter = buildActivity(index, states, month).quarters[0].date;
  const first = qoq => { const changed = new Map(index); changed.set(22109, new Map(index.get(22109)).set(quarter, { ...index.get(22109).get(quarter), qoq_pct: qoq })); return buildActivity(changed, states, month).facts[0]; };
  assert.match(first(0.94), /^O PIB cresceu 0,9% no [1-4]º trimestre de \d{4}, na comparação com o trimestre anterior\.$/);
  assert.match(first(-1.26), /^O PIB caiu 1,3%/);
  assert.match(first(-0.04), /^O PIB ficou estável no/);
});

test("O link guarda a edição do boletim de atividade", () => {
  const { state } = readShare("#bulletin?v=1&bulletin-view=atividade&bulletin-activity=" + months[2]);
  assert.deepEqual([state["bulletin-view"], state["bulletin-activity"]], ["atividade", months[2]]);
});
