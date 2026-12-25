import test from "node:test";
import assert from "node:assert/strict";
import { readDates } from "../src/month-picker.js";

test("reconhece meses, trimestres móveis, trimestres e anos", () => {
  const months = readDates([["2026-10-01", "10/2026"], ["2025-01-01", "01/2025"]]);
  assert.deepEqual([months.kind, months.years, months.items[0].slot, months.items[0].label], ["month", ["2025", "2026"], 9, "out"]);
  assert.equal(readDates([["2026-01-01", "11/2025–01/2026"]]).items[0].label, "nov–jan");
  assert.deepEqual(readDates([["2026-09-01", "3º tri/2026"], ["2026T2", "2º trimestre de 2026"]]).items.map(i => [i.kind, i.slot]), [["quarter", 2], ["quarter", 1]]);
  assert.equal(readDates([[2025, 2025], [2024, 2024]]).kind, "year");
});

test("não trata outras listas como datas", () => {
  for (const options of [[["433", "IPCA"]], [["24", "24 meses"]], [["2026-10-01", "10/2026"], ["all", "Tudo"]],
    [["2026-10-01", "01/10/2026"], ["2026-10-15", "15/10/2026"]], []])
    assert.equal(readDates(options), null);
});
