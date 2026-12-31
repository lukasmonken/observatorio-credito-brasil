import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { indexRows } from "../src/bulletin-data.js";
import { buildExternal, chapters, externalCodes, externalEditions, externalNotes, monthlyQuote } from "../src/external-bulletin.js";
import { externalHtml } from "../src/external-pdf.js";
import { finite, monthDate, monthNumber } from "../src/model.js";
import { readShare } from "../src/share.js";

const read = name => JSON.parse(readFileSync(new URL("../generated/" + name, import.meta.url)));
const config = read("site.json"), site = read(config.data), index = indexRows(site.rows), months = externalEditions(site.rows);
const bases = { comex: read(config.extensions.comex.file), rates: read(config.extensions.exchange_rates.file) };
const near = (a, b, limit = 1e-6) => assert.ok(Math.abs(a - b) <= limit, a + " " + b), back = (date, n) => monthDate(monthNumber(date) - n);
const html = bulletin => externalHtml(bulletin, { asOf: "2026-12-31", font: "" });
// Troca o valor de uma série em um mês, sem mexer na base.
const patch = (code, date, change, from = index) => { const copy = new Map(from), rows = new Map(from.get(code)); rows.set(date, { ...rows.get(date), ...change }); return copy.set(code, rows); };

test("As contas do Banco Central fecham com a soma dos meses em cada edição", () => {
  assert.equal(months.length, 12);
  for (const month of months) {
    const bulletin = buildExternal(index, bases, month), [sold, bought, net] = bulletin.accounts;
    for (const r of bulletin.accounts) {
      const sum = (end, count) => Array.from({ length: count }, (_, i) => index.get(r.code).get(back(end, i)).original).reduce((a, b) => a + b, 0);
      near(r.month, sum(r.date, 1)); near(r.twelve, sum(r.date, 12)); near(r.before, sum(back(r.date, 12), 12)); near(r.year, sum(r.date, Number(r.date.slice(5, 7))));
    }
    // A fonte arredonda cada série a uma casa: até 0,15 por mês.
    if ([sold, bought].every(r => r.date === net.date)) for (const [key, limit] of [["month", 0.16], ["year", 1.81], ["twelve", 1.81]]) near(sold[key] - bought[key], net[key], limit);
    assert.ok(bulletin.charts.length === 6 && bulletin.charts.flatMap(c => c.lines || [c]).every(c => c.points.length === 121));
    // Cada linha vai até o último mês da própria fonte, sem falha no meio.
    const last = code => [...index.get(code).values()].filter(r => finite(r.original) && r.date <= month).map(r => r.date).sort().at(-1), euro = [0, 1, 2, 3].map(n => back(month, n)).find(d => finite(monthlyQuote(bases.rates, "EUR", d)));
    assert.deepEqual(bulletin.charts.flatMap(c => c.lines || [c]).map(c => c.points.findLast(p => finite(p.value)).date), [last(3698), euro, ...[22708, 22709, 22707, 22701, 3546].map(last)]);
    for (const { points } of bulletin.charts.flatMap(c => c.lines || [c])) { const end = points.findLastIndex(p => finite(p.value)); assert.ok(points.every((p, i) => i <= end ? finite(p.value) : p.value === null)); }
    assert.ok(bulletin.facts.length >= 5 && !/undefined|NaN|null|Infinity/.test(html(bulletin) + bulletin.facts), month);
    const quoted = finite(monthlyQuote(bases.rates, "USD", month));
    assert.ok(bulletin.quotes.length === 6 && bulletin.quotes.every(q => finite(q.before) && (!quoted || [q.now, q.previous, q.change].every(finite))));
    assert.ok(bulletin.levels.filter(r => quoted || r.code).every(r => [r.now, r.previous, r.before].every(finite)));
  }
});

test("Parceiros e produtos do MDIC somam o total oficial do mês e de 12 meses", () => {
  const { comex } = bases;
  for (const month of months) {
    const { trade } = buildExternal(index, bases, month), at = comex.months.indexOf(trade.date), total = trade.partners.at(-1), rows = trade.partners.slice(0, -1);
    const official = (flow, end, count) => comex.totals.slice(end - count + 1, end + 1).reduce((t, r) => t + r[flow], 0) / 1e6;
    ["exports", "imports"].forEach((key, flow) => {
      near(total.now[key], official(flow, at, 1));
      // Se o Banco Central atrasar, a janela do MDIC pode não cobrir a edição mais antiga.
      if (at < 11) return void assert.equal(total.twelve[key], null);
      near(total.twelve[key], official(flow, at, 12));
      if (at >= 12) near(total.before[key], official(flow, at - 12, 1));
      near(rows.reduce((t, r) => t + r.twelve[key], 0), total.twelve[key]);
      const list = trade[key].slice(0, -1);
      for (const k of ["now", "twelve"]) near(list.reduce((t, r) => t + r[k], 0), trade[key].at(-1)[k]);
      near(list.reduce((t, r) => t + r.share, 0), 100);
      assert.ok(list.every(r => r.twelve >= 0) && list.slice(0, -1).every((r, i, a) => !i || a[i - 1].twelve >= r.twelve));
    });
    assert.equal(rows.at(-1).name, "Demais parceiros");
  }
});

test("A média do mês usa só os dias do mês, e mês aberto fica vazio", () => {
  // Datas e valores fixos: a cotação diária e a média do Banco Central são coletas separadas.
  const rates = { codes: { USD: 0, EUR: 1 }, dates: ["2026-01-30", "2026-02-02", "2026-02-03", "2026-02-27", "2026-03-02"], series: [[9, 5, 5.2, 5.4, 9], [9, 6, null, 6.5, 9]] };
  near(monthlyQuote(rates, "USD", "2026-02-01"), 5.2);
  near(monthlyQuote(rates, "EUR", "2026-02-01"), 6.25);
  assert.deepEqual([monthlyQuote(rates, "USD", "2026-03-01"), monthlyQuote(rates, "USD", "2025-12-01")], [null, null]);
  assert.equal(monthlyQuote(bases.rates, "EUR", bases.rates.dates.at(-1).slice(0, 8) + "01"), null);
  assert.equal(monthlyQuote(bases.rates, "EUR", "1998-05-01"), null);
});

test("As frases seguem o sinal do saldo e a direção do dólar", () => {
  // O mês mais novo em que todas as contas já saíram.
  const month = months.find(m => externalCodes.every(code => finite(index.get(code).get(m)?.original))), facts = changed => buildExternal(changed, bases, month).facts, year = back(month, 12);
  assert.match(facts(patch(22707, month, { original: -1234 }))[1], /O saldo comercial ficou negativo em US\$ 1,2 bi\.$/);
  assert.match(facts(patch(22707, month, { original: 20 }))[1], /O saldo comercial ficou perto de zero\.$/);
  assert.match(facts(patch(22707, month, { sum12: index.get(22707).get(year).sum12 - 5000 }))[2], /São US\$ 5,0 bi a menos que um ano antes\.$/);
  assert.match(facts(patch(22707, month, { sum12: index.get(22707).get(year).sum12 }))[2], /praticamente o mesmo\.$/);
  assert.match(facts(patch(22701, month, { sum12: 3000 }, patch(22701, year, { sum12: -2000 })))[3], /tiveram superávit de US\$ 3,0 bi em 12 meses\. Um ano antes, houve déficit de US\$ 2,0 bi\.$/);
  const dollar = (now, before, past) => facts(patch(3698, month, { original: now }, patch(3698, back(month, 1), { original: before }, patch(3698, year, { original: past }))))[0];
  assert.match(dollar(5.001, 5, 6.25), /Ficou estável em um mês e caiu 20,0% em um ano\.$/);
  assert.match(dollar(4, 5, 8), /Caiu 20,0% em um mês e 50,0% em um ano\.$/);
});

test("Dado ausente vira traço, e indicador atrasado diz até quando vai", () => {
  const [month] = months, late = indexRows(site.rows.filter(r => !([22701, 3546].includes(r.code) && r.date >= month)));
  const bulletin = buildExternal(late, bases, month);
  assert.match(bulletin.accounts[3].name, /^Transações correntes \(até \d{2}\/\d{4}\)$/);
  assert.equal(bulletin.levels[2].date, [...late.get(3546).values()].filter(r => finite(r.original)).map(r => r.date).sort().at(-1));
  assert.equal(bulletin.months[0].current, null);
  // Com a janela do MDIC um ou dois meses à frente, a edição antiga perde a comparação e depois os 12 meses.
  const oldest = months.at(-1), shifted = (edition, at) => ({ ...bases, comex: { ...bases.comex, months: bases.comex.months.map((_, i) => back(edition, at - i)) } });
  for (const at of [12, 11, 10, -1]) {
    const old = buildExternal(index, shifted(oldest, at), oldest), notes = externalNotes(old).join(" ");
    assert.equal(notes.includes("não cobre"), at < 12);
    assert.ok(!old.trade.late);
    assert.equal(finite(old.trade.partners[0].before.exports), at >= 12);
    assert.equal(finite(old.trade.partners[0].twelve.exports), at >= 11);
    assert.equal(old.facts.length, at >= 11 ? 6 : 5);
    assert.ok(!/undefined|NaN|null|Infinity/.test(html(old) + old.facts));
  }
  // Com o MDIC um mês atrás, os quadros mostram o último mês publicado, com a data, e nada fica vazio.
  const ahead = buildExternal(index, shifted(month, 24), month), until = back(month, 1), label = until.slice(5, 7) + "/" + until.slice(0, 4);
  assert.ok(ahead.trade.late && !ahead.trade.partial && ahead.trade.date === until);
  assert.ok(ahead.facts.at(-1).startsWith("Pelos registros do MDIC em 12 meses até " + label + ","));
  assert.ok(externalNotes(ahead).some(t => t.startsWith("Os dados do MDIC desta edição vão até " + label)) && !externalNotes(ahead).some(t => t.includes("não cobre")));
  assert.ok(html(ahead).includes("Parceiros comerciais em " + label) && [...ahead.trade.exports, ...ahead.trade.imports].every(r => [r.now, r.before, r.twelve].every(finite)));
  assert.ok(!/undefined|NaN|null|Infinity/.test(html(buildExternal(new Map(), bases, month))));
  for (const code of externalCodes) { const lost = new Map(index); lost.delete(code); const b = buildExternal(lost, bases, month); assert.ok(!/undefined|NaN|null|Infinity/.test(html(b) + b.facts), "série " + code); }
});

test("Todo capítulo do MDIC tem nome curto que cabe em uma linha e não perde parte importante", () => {
  const { comex } = bases, count = comex.months.length * 2;
  assert.ok(Object.keys(chapters).every(code => comex.products[code]));
  for (const code of Object.keys(comex.products).filter(c => c !== "NA")) {
    const only = { ...comex, series: [[comex.countries[0], code, ...Array(count).fill(1e9)]] }, { name } = buildExternal(index, { ...bases, comex: only }, months[0]).trade.exports[0];
    assert.ok(name.endsWith(" (" + code + ")") && name.length <= 52, name);
  }
  assert.match(chapters["04"], /ovos/); assert.match(chapters[25], /cimento/); assert.match(chapters[33], /Perfumes/); assert.match(chapters[94], /iluminação/);
});

test("O link guarda a edição do boletim de setor externo", () => {
  const { state } = readShare("#bulletin?v=1&bulletin-view=externo&bulletin-external=" + months[2]);
  assert.deepEqual([state["bulletin-view"], state["bulletin-external"]], ["externo", months[2]]);
});
