import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accumulatedGrowth, activityCodes, activityEditions, buildActivity } from "../src/activity-bulletin.js";
import { activityHtml } from "../src/activity-pdf.js";
import { indexRows } from "../src/bulletin-data.js";
import { monthDate, monthNumber } from "../src/model.js";
import { readShare } from "../src/share.js";

const read = name => JSON.parse(readFileSync(new URL("../generated/" + name, import.meta.url)));
const config = read("site.json"), site = read(config.data), index = indexRows(site.rows), months = activityEditions(site.rows);
const states = { retail: read(config.extensions.state_retail.file), states: read(config.extensions.state_gdp.file) };
const near = (a, b, limit = 1e-9) => assert.ok(Math.abs(a - b) <= limit, a + " " + b);
// Uma fonte pode atrasar: sem o número na base, o boletim também fica sem ele.
const same = (a, b) => Number.isFinite(b) ? near(a, b) : assert.equal(a, null), known = points => points.findLast(p => Number.isFinite(p.value));

test("Cada edição repete as variações da base e não tem texto quebrado", () => {
  assert.equal(months.length, 12);
  for (const month of months) {
    const bulletin = buildActivity(index, states, month), [now] = bulletin.quarters;
    assert.equal(bulletin.quarters.length, 9);
    assert.ok(monthNumber(now.date) + 2 <= monthNumber(month) && monthNumber(month) - monthNumber(now.date) <= 13, month + " " + now.date);
    near(now.annual, index.get(22099).get(now.date).yoy_pct);
    same(now.change, index.get(22109).get(now.date)?.qoq_pct);
    for (const r of [...bulletin.indicators, ...bulletin.parts.flatMap(p => p.rows)]) same(r.annual, index.get(r.code).get(r.date)?.yoy_pct);
    for (const r of bulletin.indicators) assert.ok(Number.isFinite(r.annual) && r.date <= month && r.name === r.label + (r.date < month ? ` (até ${r.date.slice(5, 7)}/${r.date.slice(0, 4)})` : ""));
    for (const r of bulletin.parts.flatMap(p => p.rows)) assert.ok(r.quarters.length === 5 && r.quarters.at(-1) === r.annual);
    // O comércio por estado é outra coleta e pode ter revisão que o Banco Central ainda não traz. Por isso, a conta é conferida na própria base.
    const { shops } = bulletin, volume = states.retail.series.volume.BR, i = states.retail.dates.indexOf(shops.date), total = end => volume.slice(end - 11, end + 1).reduce((a, b) => a + b, 0);
    near(shops.brazil.twelve, 100 * (total(i) / total(i - 12) - 1)); near(shops.brazil.before, 100 * (volume[i] / volume[i - 12] - 1));
    assert.ok(shops.date <= month && shops.states.length === 27);
    near(bulletin.produced.states.reduce((t, s) => t + s.share, 0), 100, 1e-6);
    assert.ok(bulletin.produced.year < Number(month.slice(0, 4)));
    assert.ok(bulletin.charts.length === 6 && bulletin.charts.every(c => c.points.every(p => p.value === null || Number.isFinite(p.value))));
    assert.equal(bulletin.charts[0].points.at(-1).value, now.twelve);
    // Se a fonte atrasar, a linha para no último mês dela, com o mesmo número da tabela.
    bulletin.indicators.forEach((r, k) => assert.deepEqual(known(bulletin.charts[k + 2].points), { date: r.date, value: r.twelve }));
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
  const [month] = months, late = indexRows(site.rows.filter(r => !(r.code === 23982 && r.date >= month)));
  assert.match(buildActivity(late, states, month).indicators.at(-1).name, /^Serviços \(até \d{2}\/\d{4}\)$/);
  const quarter = buildActivity(index, states, month).quarters[0].date;
  const first = qoq => { const changed = new Map(index); changed.set(22109, new Map(index.get(22109)).set(quarter, { ...index.get(22109).get(quarter), qoq_pct: qoq })); return buildActivity(changed, states, month).facts[0]; };
  assert.match(first(0.94), /^O PIB cresceu 0,9% no [1-4]º trimestre de \d{4}, na comparação com o trimestre anterior\.$/);
  assert.match(first(-1.26), /^O PIB caiu 1,3%/);
  assert.match(first(-0.04), /^O PIB ficou estável no/);
});

test("Série ausente na base vira traço e não derruba nenhuma edição", () => {
  for (const code of activityCodes) for (const month of months) {
    const lost = new Map(index); lost.delete(code);
    const bulletin = buildActivity(lost, states, month);
    assert.ok(bulletin.quarters.length === 9 && !/undefined|NaN|null|Infinity/.test(activityHtml(bulletin, { asOf: "2026-12-31", font: "" }) + bulletin.facts), code + " " + month);
  }
  const lost = new Map(index); lost.delete(1455); lost.delete(22099); lost.delete(22109);
  const { indicators, quarters, quarter, facts } = buildActivity(lost, states, "2026-04-01"), trade = indicators.find(r => r.code === 1455);
  assert.deepEqual([trade.name, trade.annual, trade.twelve, quarter, quarters[0].twelve], ["Comércio", null, null, "1º tri/2026", null]);
  assert.deepEqual(["2026-05-01", "2026-06-01"].map(m => buildActivity(lost, states, m).quarter), ["1º tri/2026", "2º tri/2026"]);
  assert.ok(!facts.some(f => f.startsWith("O PIB") || f.includes("comércio, ")));
});

test("O link guarda a edição do boletim de atividade", () => {
  const { state } = readShare("#bulletin?v=1&bulletin-view=atividade&bulletin-activity=" + months[2]);
  assert.deepEqual([state["bulletin-view"], state["bulletin-activity"]], ["atividade", months[2]]);
});
