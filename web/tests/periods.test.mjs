import assert from "node:assert/strict";
import test from "node:test";
import { monthDate, monthNumber } from "../src/model.js";
import { availableGovernments, comparePeriods, governments, periodExport } from "../src/periods.js";
import { readShare, shareHash } from "../src/share.js";

const range = (start, end) => ({ name: "Personalizado", start: start + "-01", end: end + "-01" });
const ranges = [range("2024-11", "2024-12"), range("2025-01", "2025-04")];
const series = (code, values, start = "2024-11", step = 1) => ({
  catalog: [{ code, name: "Indicador", unit: "%", source: "BCB", source_url: "https://www.bcb.gov.br/" }],
  rows: values.map((original, i) => ({ code, original, date: monthDate(monthNumber(start) + i * step) })),
});
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, actual + " ≠ " + expected);

test("Períodos incluem o primeiro mês da inflação, preservam deflação e igualam pelo início", () => {
  for (const code of [433, 188, 189]) {
    const data = series(code, [10, -10, 10, 10, 99]);
    const result = comparePeriods(data, code, ranges, "matched");
    const [a, b] = result.periods;
    close(a.summary, -1);
    close(b.summary, 21);
    close(result.delta, 22);
    assert.equal(a.partial, false);
    assert.equal(b.partial, true);
    assert.equal(b.shortened, true);
    assert.equal(b.end, "2025-02-01");
    assert.equal(result.unit, "%");
    const full = comparePeriods(data, code, ranges, "full");
    assert.equal(full.periods[1].count, 3);
    assert.equal(full.delta, null);
    assert.match(full.reason, /Durações diferentes/);
    const csv = periodExport(result, { snapshot_id: "coleta" });
    assert.equal(csv.length, 4);
    assert.equal(csv.at(-1).window_end, "2025-02-01");
    assert.equal(csv.at(-1).requested_end, "2025-04-01");
    assert.equal(csv.at(-1).snapshot_id, "coleta");
    assert.equal(csv.at(-1).position, 2);
    assert.equal(csv.at(-1).original, 10);
    close(csv.at(-1).value, 21);
  }
});

test("O mandato de 2027 só aparece com dado e termina na última referência", () => {
  const before = series(432, [15, 14.5], "2026-11");
  assert.deepEqual(availableGovernments(before.rows), governments.slice(1));
  const data = series(432, [15, 14.5, 14, 13], "2026-11");
  const [term, previous] = availableGovernments(data.rows);
  assert.deepEqual(term, { id: "mandato-2027", name: "Mandato iniciado em 2027", start: "2027-01-01", end: "2027-02-01", open: true });
  assert.equal(previous.id, "lula-3");
  assert.equal(governments[0].end, undefined);
  const { periods: [a, b] } = comparePeriods(data, 432, [range("2026-11", "2026-12"), term], "matched");
  assert.equal(a.summary, 14.75);
  assert.equal(b.summary, 13.5);
  assert.equal(b.partial, false);
});

test("Selic e câmbio usam médias simples e as razões usam o valor final", () => {
  for (const code of [432, 3698, 13762, 4513, 20622]) {
    const data = series(code, [4, 8, 0, 2]);
    const { periods: [a,b], delta } = comparePeriods(data, code, ranges, "matched");
    const mean = [432, 3698].includes(code);
    assert.equal(a.summary, mean ? 6 : 8);
    assert.equal(b.summary, mean ? 1 : 2);
    assert.equal(delta, mean ? -5 : -6);
    assert.equal(b.rows[0].value, 0);
  }
});

test("Inadimplência PF mantém as trajetórias mas suprime a diferença na quebra de janeiro de 2025", () => {
  const { accounting, delta, periods: [a,b] } = comparePeriods(series(21084, [2,3,4,5]), 21084, ranges, "matched");
  assert.equal(accounting, true);
  assert.equal(delta, null);
  assert.deepEqual([a.summary, b.summary], [3, 5]);
  const same = comparePeriods(series(21084, [2,3,4,5]), 21084, [ranges[1], ranges[1]], "matched");
  assert.equal(same.delta, 0);
  assert.equal(same.accounting, false);
});

test("PIB usa apenas trimestres civis completos e uma base anterior ao primeiro trimestre", () => {
  const data = series(22109, [100,110,121,119,130], "2024-01", 3);
  const intervals = [range("2024-02", "2024-11"), range("2024-10", "2025-04")];
  const result = comparePeriods(data, 22109, intervals, "matched");
  const [a,b] = result.periods;
  assert.deepEqual([a.start, a.end, a.count], ["2024-04-01", "2024-09-01", 2]);
  assert.equal(a.rows[0].reference_period, "2º tri/2024");
  assert.equal(a.baseDate, "2024-01-01");
  close(a.summary, 21);
  assert.equal(b.end, "2025-03-01");
  close(b.summary, (130 / 121 - 1) * 100);
  assert.equal(periodExport(result, {})[0].base_value, 100);
  assert.match(comparePeriods(data, 22109, ranges, "matched").error, /trimestre completo/);
});

test("O IBC-Br precisa do mês anterior e a PNAD começa no fim do primeiro trimestre móvel", () => {
  assert.match(comparePeriods(series(24364, [1,2,3,4]), 24364, ranges, "matched").error, /anterior/);
  const ibc = comparePeriods(series(24364, [100, 101, 105, 110, 109], "2024-10"), 24364, ranges, "matched");
  close(ibc.periods[0].summary, 5);
  assert.equal(ibc.periods[1].base, 105);
  const data = series(24369, [9,8,7,6,5,4,3,2], "2024-09");
  const windows = [range("2024-09", "2024-12"), ranges[1]];
  const [a,b] = comparePeriods(data, 24369, windows, "matched").periods;
  assert.equal(a.rows[0].reference_period, "09/2024–11/2024");
  assert.equal(a.count, 2);
  assert.equal(b.rows[0].date, "2025-03-01");
  assert.equal(b.summary, 2);
  assert.match(comparePeriods(data, 24369, ranges, "matched").error, /trimestre completo/);
});

test("Períodos rejeitam lacunas, duplicatas, inversão de datas e série ausente", () => {
  const data = series(433, [1, null, 3, 4]);
  const compare = () => comparePeriods(data, 433, ranges, "matched").error;
  assert.match(compare(), /12\/2024/);
  data.rows.splice(1, 1);
  assert.match(compare(), /12\/2024/);
  data.rows.push(data.rows[0]);
  assert.match(compare(), /duplicadas/);
  assert.match(comparePeriods(data, 432, ranges, "matched").error, /indisponível/);
  assert.match(comparePeriods(data, 433, [range("2025-05", "2025-04"), ranges[1]], "full").error, /datas/);
});

test("Maio de 2016 fica fora dos recortes de governo e os meses personalizados voltam pelo link", () => {
  assert.equal(governments.some(g => g.start <= "2016-05-01" && g.end >= "2016-05-01"), false);
  assert.equal(governments.find(g => g.id === "temer").start, "2016-06-01");
  const state = { "comparison-view": "periods", "period-code": "433", "period-window": "full",
    "period-a": "custom", "period-a-start": "2016-05-01", "period-a-end": "2016-06-01", "period-b": "temer" };
  assert.deepEqual(readShare(shareHash("comparison", state)), { page: "comparison", state });
});
