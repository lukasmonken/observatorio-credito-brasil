import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { latest, parentOf, partsOf, plainName, total } from "../src/public-accounts.js";
import { readShare, shareHash } from "../src/share.js";

const data = JSON.parse(readFileSync(new URL("../../data/extensions/public_accounts.json", import.meta.url)));
const near = (a, b, limit = 1e-9) => assert.ok(Math.abs(a - b) <= limit, a + " " + b);
const dates = Array.from({ length: 26 }, (_, i) => (2020 + Math.floor(i / 12)) + "-" + String(i % 12 + 1).padStart(2, "0") + "-01");
const flat = v => Array(26).fill(v);
const base = { dates, factors: dates.map((_, i) => i < 12 ? 2 : 1), accounts: [
  { code: "4", name: "DESPESA TOTAL", values: flat(100) }, { code: "4.1", name: "A", values: flat(60) }, { code: "4.1.1", name: "Só uma", values: flat(12) },
  { code: "4.2", name: "B", values: [...Array(20).fill(0), ...Array(6).fill(30)] }, { code: "4.3", name: "C", values: flat(0) },
  { code: "9", name: "JUROS NOMINAIS", values: [...Array(25).fill(-5), null] }] };

test("Soma no mês, no ano e em 12 meses, com e sem inflação", () => {
  const all = base.accounts[0];
  near(total(base, all, 25, "month", false), 100);
  near(total(base, all, 25, "year", false), 200);
  near(total(base, all, 25, "rolling", false), 1200);
  // Dos 12 meses até 02/2021, dez são de 2020 e valem o dobro.
  near(total(base, all, 13, "rolling", true), 10 * 200 + 2 * 100);
  assert.equal(total(base, all, 10, "rolling", false), null);
  assert.equal(total(base, base.accounts[5], 25, "month", false), null);
  assert.equal(latest(base.accounts[5], 25), 24);
});

test("Partes, valor sem detalhamento e valor já incluído", () => {
  const { parent, parts } = partsOf(base, "4", 25, "month", false);
  assert.deepEqual(parts.map(p => [p.name, p.value, p.share]), [["A", 60, 60], ["B", 30, 30], ["Sem detalhamento na fonte", 10, 10]]);
  near(parts.reduce((t, p) => t + p.value, 0), parent.value);
  assert.equal(parts[0].change, 0);
  // A conta B só começa em 09/2021. Não há um ano antes para comparar.
  assert.equal(parts[1].change, null);
  const single = partsOf(base, "4.1", 25, "month", false);
  assert.deepEqual([single.parts.length, single.inside[0].value, single.inside[0].share], [0, 12, 20]);
  assert.equal(partsOf(base, "9", 25, "month", false).parent.value, -5);
});

test("Nos dados publicados, as partes somam cada conta e os nomes não se repetem entre irmãs", () => {
  const last = data.dates.length - 1;
  for (const { code } of data.accounts) for (const period of ["month", "year", "rolling"]) {
    const { parent, parts } = partsOf(data, code, last, period, true);
    if (parts.length) near(parts.reduce((t, p) => t + p.value, 0), parent.value, 1);
    assert.ok(parts.every(p => p.code), code + " sem detalhamento completo no último mês");
  }
  const names = data.accounts.map(a => parentOf(a.code) + "|" + plainName(a));
  assert.equal(new Set(names).size, names.length);
});

test("Link guarda a conta, o mês e a medida, e recusa um código inválido", () => {
  const state = { "fiscal-view": "contas", "accounts-open": "4.4.2.1", "accounts-date": "2020-12-01", "accounts-period": "year", "accounts-price": "nominal" };
  assert.deepEqual(readShare(shareHash("fiscal", state)), { page: "fiscal", state });
  assert.equal(readShare("#fiscal?v=1&fiscal-view=contas&accounts-open=<b>").state["accounts-open"], undefined);
});
