import test from "node:test";
import assert from "node:assert/strict";
import { nextReleases } from "../src/releases.js";

const rows = Object.entries({ 22707: "2026-11-01", 24364: "2026-10-01", 20539: "2026-10-01", 13762: "2026-10-01" })
  .map(([code, date]) => ({ code: Number(code), date, original: 1 }));
const base = {
  rows,
  manifest: { as_of: "2026-12-22", summary: { release_calendar: {
    external: { "2027-01": "2027-01-25", "2026-12": "2026-12-18" },
    ibc: { "2026-12": "2026-12-11", "2027-01": "2027-01-18" },
    credit: { "2027-01": "2027-01-28", "2026-12": "2026-12-28" },
    fiscal: { "2026-12": "2026-12-30", "2027-01": "2027-01-29" },
  } } },
  focus: { rows: [{ meetings: [["R8/2026", "2026-12-24", 13.75, true], ["R1/2027", "2027-01-27", 13.75, false], ["R2/2027", "2027-03-17", 13.75, false]] }] },
};
const brief = (data, today) => nextReleases(data, today).map(i => [i.date, i.name, i.reference]);

test("Próximas divulgações trazem uma data por grupo e o mês do dado, da mais próxima à mais distante", () => {
  assert.deepEqual(brief(base, "2026-12-23"), [
    ["2026-12-28", "Crédito", "2026-11-01"],
    ["2026-12-30", "Contas públicas", "2026-11-01"],
    ["2027-01-18", "IBC-Br", "2026-11-01"],
    ["2027-01-25", "Setor externo", "2026-12-01"],
    ["2027-01-27", "Decisão do Copom", null],
  ]);
});

test("No dia da divulgação o item fica até o dado entrar na base e depois avança", () => {
  assert.equal(brief(base, "2026-12-28")[0][1], "Crédito");
  const collected = { ...base, rows: [...rows, { code: 20539, date: "2026-11-01", original: 2 }] };
  const credit = brief(collected, "2026-12-28").find(i => i[1] === "Crédito");
  assert.deepEqual(credit, ["2027-01-28", "Crédito", "2026-12-01"]);
  // Um mês sem valor numérico ainda não foi divulgado.
  const empty = { ...base, rows: [...rows, { code: 20539, date: "2026-11-01", original: null }] };
  assert.equal(brief(empty, "2026-12-28")[0][0], "2026-12-28");
});

test("Agenda ausente, incompleta ou vencida não inventa datas", () => {
  assert.deepEqual(nextReleases({ rows, manifest: { summary: {} } }, "2026-12-23"), []);
  assert.deepEqual(nextReleases({ rows: [], manifest: base.manifest }, "2026-12-23"), []);
  assert.deepEqual(brief(base, "2027-06-01"), []);
});
