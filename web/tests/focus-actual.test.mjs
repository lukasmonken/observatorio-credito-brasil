import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { focusResults, forecastErrors } from "../src/focus-actual.js";
import { readShare, shareHash } from "../src/share.js";

const survey = {
  survey_date: "2023-11-30", window_start: "2023-12-01",
  prices: [1, -0.5, 2, 4], closing_targets: [[8, false], [9, false], [9.25, true]],
};
const readings = [
  { code: 433, date: "2023-11-01", original: 30 },
  { code: 433, date: "2023-12-01", original: -1 },
  { code: 433, date: "2024-01-01", original: 0 },
  { code: 433, date: "2024-02-01", original: 1 },
  { code: 433, date: "2024-03-01", original: 12 },
  { code: 432, date: "2024-02-01", original: 8.75 },
];

test("IPCA compõe somente os meses completos depois da pesquisa, inclusive fevereiro bissexto", () => {
  const [r] = focusResults([survey], readings, "ipca", 3);
  assert.equal(r.date, "2024-02-01");
  assert.equal(r.window_start, "2023-12-01");
  assert.equal(r.window_end, "2024-02-29");
  assert.ok(Math.abs(r.forecast - 100 * (1.01 * 0.995 * 1.02 - 1)) < 1e-12);
  assert.ok(Math.abs(r.actual + 0.01) < 1e-12);
  assert.equal(r.surprise_pp, r.actual - r.forecast);
  assert.equal(focusResults([survey], readings, "ipca", 1)[0].actual, -1);
});

test("Uma lacuna invalida a janela do IPCA, sem antecipar o próximo mês", () => {
  const compare = (s, rows = readings) => focusResults([s], rows, "ipca", 3);
  assert.deepEqual(compare(survey, readings.filter(r => r.date !== "2024-01-01")), []);
  for (const invalid of [null, -100, NaN, Infinity]) {
    assert.deepEqual(compare({ ...survey, prices: [1, invalid, 2] }), []);
    assert.deepEqual(compare(survey, readings.map((r, i) => i === 2 ? { ...r, original: invalid } : r)), []);
  }
  assert.deepEqual(compare({ ...survey, window_start: "2023-11-01" }), []);
  assert.deepEqual(focusResults([survey], readings, "ipca", 12), []);
  assert.deepEqual(focusResults([survey], readings, "ipca", 2), []);
  assert.deepEqual(focusResults([survey], readings, "outro", 3), []);
});

test("Selic usa apenas o fechamento exato, sem acumular juros ou exigir meses intermediários", () => {
  const [r] = focusResults([survey], readings, "selic", 3);
  assert.equal(r.forecast, 9.25);
  assert.equal(r.actual, 8.75);
  assert.equal(r.surprise_pp, -0.5);
  assert.equal(r.estimated_calendar, true);
  assert.deepEqual(focusResults([survey], readings, "selic", 1), []);
  assert.deepEqual(focusResults([{ ...survey, closing_targets: [] }], readings, "selic", 3), []);
});

test("Erro absoluto e diferença assinada são calculados sobre os mesmos pares", () => {
  assert.deepEqual(forecastErrors([-2, 0.5, 0].map(surprise_pp => ({ surprise_pp }))),
    { mean: -0.5, absolute: 2.5 / 3 });
  assert.equal(forecastErrors([]), null);
});

test("IPCA em 12 meses confere com o acumulado do cenário e o cálculo independente do catálogo", () => {
  const read = file => JSON.parse(readFileSync(new URL("../generated/" + file, import.meta.url)));
  const data = read(read("site.json").data);
  const projections = new Map(data.focus.rows.map(r => [r.survey_date, r.ipca]));
  const actuals = new Map(data.rows.filter(r => r.code === 433).map(r => [r.date, r.inflation12]));
  const rows = focusResults(data.focus.rows, data.rows, "ipca", 12);
  assert.ok(rows.length > 0);
  for (const r of rows) {
    assert.ok(Math.abs(r.forecast - projections.get(r.survey_date)) < 1e-10);
    assert.ok(Math.abs(r.actual - actuals.get(r.date)) < 1e-10);
  }
});

test("O link mantém o indicador, o horizonte e o intervalo de realização", () => {
  const state = { "credit-view": "focus-actual", "actual-indicator": "selic", "actual-horizon": "6",
    actualstart: "2023-05-01", actualend: "2024-07-01" };
  assert.deepEqual(readShare(shareHash("credit", state)), { page: "credit", state });
});
