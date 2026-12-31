import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { indexRows } from "../src/bulletin-data.js";
import { buildCredit, creditCodes, creditEditions, creditNotes, yearGrowth } from "../src/credit-bulletin.js";
import { creditHtml } from "../src/credit-pdf.js";
import { monthDate, monthNumber } from "../src/model.js";
import { readShare } from "../src/share.js";

const read = name => JSON.parse(readFileSync(new URL("../generated/" + name, import.meta.url)));
const config = read("site.json"), site = read(config.data), index = indexRows(site.rows), months = creditEditions(site.rows);
const extra = id => read(config.extensions[id].file), bases = { detail: extra("credit_detail"), states: extra("credit_states"), sectors: extra("sector_credit") };
const near = (a, b, limit = 1e-9) => assert.ok(Math.abs(a - b) <= limit, a + " " + b), back = (date, n) => monthDate(monthNumber(date) - n);
// Troca valores da base numa cópia: { código: { mês: campos } }.
const changed = edits => { const copy = new Map(index); for (const [code, list] of Object.entries(edits)) { const series = new Map(index.get(+code)); for (const [date, fields] of Object.entries(list)) series.set(date, { ...series.get(date), ...fields }); copy.set(+code, series); } return copy; };

test("Cada edição repete a base, só usa meses encerrados e não tem texto quebrado", () => {
  assert.equal(months.length, 12);
  for (const month of months) {
    const b = buildCredit(index, bases, month), rows = b.indicators.flatMap(g => g.rows);
    assert.equal(rows.length, 15);
    for (const r of rows) {
      const source = index.get(r.code).get(r.date);
      assert.ok(r.date <= month && r.now === source.original);
      near(r.monthly, source.diff_pp, 1e-6); near(r.annual, source.diff12_pp, 1e-6);
    }
    for (const r of b.loans) near(r.annual, 100 * (index.get(r.code).get(r.date).sum12 / index.get(r.code).get(back(r.date, 12)).sum12 - 1));
    // Famílias e empresas somam o total, no saldo e nas novas operações.
    for (const [list, key] of [[b.balances, "balance"], [b.loans, "value"]]) if (list.every(r => r.date === list[0].date)) near(list[0][key], list[1][key] + list[2][key], 2);
    for (const date of [b.date, b.places.date, b.business.date]) assert.ok(date <= month && bases.detail.dates.includes(b.date), month + " " + date);
    // As modalidades repetem a própria base. A base principal é outra coleta e pode já ter a revisão do Banco Central.
    const { series } = bases.detail, at = bases.detail.dates.indexOf(b.date);
    for (const m of b.modalities) for (const r of m.rows) {
      const codes = bases.detail.modalities.find(x => x.segment === m.segment && x.name === r.name);
      near(r.balance, series[codes.balance][at]); near(r.growth, 100 * (series[codes.balance][at] / series[codes.balance][at - 12] - 1), 1e-6);
      for (const [value, change, code] of [["rate", "change", codes.rate], ["arrears", "arrearsChange", codes.default]]) { assert.equal(r[value], series[code][at] ?? null); if (r[change] !== null) near(r[change], series[code][at] - series[code][at - 12]); }
    }
    for (const m of b.modalities) assert.ok(m.rows.reduce((t, r) => t + r.balance, 0) < m.balance);
    assert.equal(b.places.states.length, 27);
    near(b.places.states.reduce((t, s) => t + s.balance, 0), b.places.brazil.balance, 1e-6);
    near(b.business.sectors.reduce((t, s) => t + s.share, 0), 100, 1e-6);
    assert.ok(b.charts.length === 6 && b.charts.flatMap(c => c.lines || [c]).every(l => l.points.length === 121 && l.points.slice(0, -4).every(p => Number.isFinite(p.value))));
    assert.equal(b.facts.length, 6);
    assert.ok(!/undefined|NaN|null|Infinity|false/.test(creditHtml(b, { asOf: "2026-12-31", font: "" }) + b.facts.join(" ")), month);
  }
});

test("Cada modalidade aponta para as séries certas do Banco Central", () => {
  // Séries de saldo, inadimplência e juros listadas em docs/aberturas-credito.md.
  const expected = { PF: { "Consignado": [20579, 21119, 20747], "Crédito pessoal não consignado": [20574, 21114, 20742], "Veículos": [20581, 21121, 20749], "Aquisição de outros bens": [20582, 21122, 20750],
    "Cartão rotativo": [20587, 21127, 22022], "Cartão parcelado": [20588, 21128, 22023], "Cheque especial": [20573, 21113, 20741] },
  PJ: { "Capital de giro": [20550, 21093, 20725], "Duplicatas e recebíveis": [20544, 21087, 20719], "Antecipação de faturas de cartão": [20546, 21089, 20721], "Veículos": [20553, 21096, 20728],
    "Aquisição de outros bens": [20554, 21097, 20729], "Conta garantida": [20551, 21094, 20726], "Cartão rotativo": [20561, 21104, 22019], "Cartão parcelado": [20562, 21105, 22020], "Financiamento a exportações": [20567, 21109, 20738] } };
  const found = { PF: {}, PJ: {} };
  for (const m of bases.detail.modalities) found[m.segment][m.name] = [m.balance, m.default, m.rate];
  assert.deepEqual(found, expected);
  assert.deepEqual(bases.detail.totals, { PF: 20570, PJ: 20543 });
});

test("As frases seguem o sinal, a estabilidade e o dado ausente", () => {
  // O mês mais novo em que todas as fontes das frases já saíram.
  const month = months.find(m => [20714, 20716, 20715, 432, 21084, 21083].every(code => Number.isFinite(index.get(code).get(m)?.original))), before = back(month, 1), year = back(month, 12);
  const first = (now, last, old) => buildCredit(changed({ 20714: { [month]: { original: now }, [before]: { original: last }, [year]: { original: old } } }), bases, month).facts[0];
  assert.match(first(30, 29, 32), /foram de 30,00% ao ano em .+, 1,00 ponto percentual acima do mês anterior e 2,00 pontos percentuais abaixo de um ano antes\.$/);
  assert.match(first(30, 30.001, 30), /, no mesmo nível do mês anterior e no mesmo nível de um ano antes\.$/);
  const balance = (yoy, real) => buildCredit(changed({ 20539: { [month]: { yoy_pct: yoy, real_yoy_pct: real } } }), bases, month).facts[2];
  assert.match(balance(-3.21, -7.5), /trilhões, queda de 3,2% em 12 meses \(−7,5% descontada a inflação\)\.$/);
  assert.match(balance(0.04, null), /trilhões, sem variação em 12 meses\.$/);
  const lost = new Map(index); lost.delete(20714); lost.delete(29034); lost.delete(25351);
  const b = buildCredit(lost, bases, month);
  assert.equal(b.facts.length, 4);
  assert.ok(!/undefined|NaN|null|Infinity/.test(creditHtml(b, { asOf: "2026-12-31", font: "" })));
});

test("Dado atrasado avisa até quando vai", () => {
  const [month] = months, late = indexRows(site.rows.filter(r => !(r.code === 21084 && r.date >= month)));
  const row = buildCredit(late, bases, month).indicators[2].rows[1];
  assert.match(row.name, /^Famílias \(até \d{2}\/\d{4}\)$/);
  assert.equal(row.date, [...late.get(21084).values()].filter(r => Number.isFinite(r.original)).map(r => r.date).sort().at(-1));
});

test("Série ausente na base não derruba nenhuma edição", () => {
  for (const code of creditCodes) { const lost = new Map(index); lost.delete(code); const b = buildCredit(lost, bases, months[0]); assert.ok(!/undefined|NaN|null|Infinity|false/.test(creditHtml(b, { asOf: "2026-12-31", font: "" }) + b.facts), "série " + code); }
});

test("A mudança contábil só é citada quando a comparação de um ano passa por ela", () => {
  // Meses fixos, para o teste valer em qualquer data.
  for (const [month, crosses] of [["2024-12-01", false], ["2025-01-01", true], ["2025-12-01", true], ["2026-01-01", false]]) {
    const b = buildCredit(index, bases, month), html = creditHtml(b, { asOf: "2026-12-31", font: "" });
    assert.equal(/mudança contábil/.test(b.facts[3]), crosses, month);
    assert.deepEqual(b.crossing, { detail: crosses, states: crosses });
    assert.equal(html.split("A comparação dos atrasos em um ano passa pela mudança contábil").length - 1, crosses ? 2 : 0, month);
  }
  assert.ok(creditNotes.some(n => n.includes("janeiro de 2025")));
});

test("A soma de 12 meses fica vazia sem o período completo", () => {
  const date = i => monthDate(monthNumber("2024-01-01") + i), series = new Map(Array.from({ length: 24 }, (_, i) => [date(i), { original: i < 12 ? 100 : 110 }]));
  near(yearGrowth(series, date(23), "original"), 10);
  assert.equal(yearGrowth(series, date(22), "original"), null);
  series.delete(date(3));
  assert.equal(yearGrowth(series, date(23), "original"), null);
  assert.equal(yearGrowth(undefined, date(23), "original"), null);
});

test("O link guarda a edição do boletim de juros e crédito", () => {
  const { state } = readShare("#bulletin?v=1&bulletin-view=credito&bulletin-credit=" + months[2]);
  assert.deepEqual([state["bulletin-view"], state["bulletin-credit"]], ["credito", months[2]]);
});

test("Base extra atrasada mostra o próprio mês, e nenhuma alta não vira zero", () => {
  const month = "2026-01-01", before = "2025-12-01", { detail, states, sectors } = structuredClone(bases);
  for (const base of [detail, states, sectors]) { const n = base.dates.indexOf(before) + 1; base.dates.length = n; for (const list of Object.values(base.series)) list.length = n; }
  const last = detail.dates.length - 1;
  for (const { rate } of detail.modalities) detail.series[rate][last] = detail.series[rate][last - 12] - 1;
  const b = buildCredit(index, { detail, states, sectors }, month), html = creditHtml(b, { asOf: "2026-12-31", font: "" });
  assert.deepEqual([b.date, b.places.date, b.business.date], [before, before, before]);
  assert.match(b.facts[5], /^Em um ano até dezembro de 2025, os juros não subiram em nenhuma das 16 modalidades com recursos livres\. A maior queda foi em .+, de 1,00 ponto percentual\.$/);
  assert.match(html, /recursos livres em 12\/2025/); assert.match(html, /Nenhuma alta em um ano/); assert.match(html, /Saldo em 12\/2025/);
  // Os atrasos por estado e por modalidade ainda cruzam a mudança contábil, mesmo na edição seguinte.
  assert.deepEqual(b.crossing, { detail: true, states: true }); assert.doesNotMatch(b.facts[3], /mudança contábil/);
});

test("As atividades listadas são as de maior saldo, sem repetir setor", () => {
  const { business } = buildCredit(index, bases, months[0]), k = bases.sectors.dates.indexOf(business.date);
  const largest = bases.sectors.sectors.flatMap(s => s.activities.map(a => bases.sectors.series[a.code][k])).sort((a, b) => b - a).slice(0, 10);
  assert.deepEqual(business.activities.map(a => a.stock), largest);
  near(business.total.stock, business.sectors.reduce((t, s) => t + s.stock, 0));
});
