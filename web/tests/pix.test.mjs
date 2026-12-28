import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { countryRows, meansRows, stateRows } from "../src/pix.js";

const base = JSON.parse(readFileSync(new URL("../../data/extensions/pix.json", import.meta.url)));
const near = (a, b, d = 1e-9) => assert.ok(Math.abs(a - b) <= d, a + " " + b);

test("Totais do Brasil: unidades, valor médio e mudança em 12 meses", () => {
  const small = { dates: Array.from({ length: 13 }, (_, i) => "d" + i), country: { quantity: Array(12).fill(1e6).concat(2e6), value: Array(12).fill(1e5).concat(3e5) },
    fraud: { dates: ["d12"], rate: [4], accepted: [80], value: [2e6], returned: [10] } };
  const rows = countryRows(small), last = rows.at(-1);
  // 2 bilhões de Pix e R$ 300 bilhões dão R$ 150 por Pix.
  assert.deepEqual([last.quantity, last.value, last.average, last.quantity12, last.lost], [2, 300, 150, 100, 2]);
  near(last.value12, 200);
  assert.deepEqual([rows[0].quantity12, rows[0].fraud], [null, null]);
});

test("Estados: a linha Brasil é a soma dos 27", () => {
  const i = base.dates.length - 1, { brazil, states } = stateRows(base, i);
  assert.equal(states.length, 27);
  near(states.reduce((t, s) => t + s.value, 0), brazil.value, 1e-6);
  near(states.reduce((t, s) => t + s.quantity, 0), brazil.quantity, 1e-6);
  const sp = base.states.SP, me = states.find(s => s.id === "SP");
  near(me.each, sp.sent_people[i] / sp.payers[i]);
  near(me.firms, 100 * sp.received_firms[i] / (sp.received[i] + sp.received_firms[i]));
  assert.ok(states.every((s, k) => !k || states[k - 1].each >= s.each));
  assert.equal(stateRows(base, 0).brazil.growth, null);
});

test("Meios de pagamento somam 100% em todos os trimestres", () => {
  for (const q of base.quarters) near(meansRows(base, q).reduce((t, r) => t + r.share, 0), 100, 1e-6);
  assert.equal(meansRows(base, base.quarters[0])[0].before, null);
  near(meansRows(base, base.quarters[4])[0].before, meansRows(base, base.quarters[0]).find(r => r.key === meansRows(base, base.quarters[4])[0].key).share);
});
