import test from "node:test";
import assert from "node:assert/strict";
import { defaultYear, ranking } from "../src/world.js";

const data = {
  years: [2021, 2022, 2023, 2024, 2025],
  countries: [["BRA", "Brasil", "latin"], ["MEX", "México", "latin"], ["USA", "Estados Unidos", "advanced"]].map(([code, name, group]) => ({ code, name, group })),
  series: { gdp: { BRA: [1, 2, 3, 4, 5], MEX: [1, 1, 1, 4, null], USA: [2, null, 2, 9, null] } },
};

test("Ano inicial exige o Brasil e dois terços dos países", () => {
  assert.equal(defaultYear(data, "gdp"), 2024);
});

test("Lista ordena, divide empates e deixa sem dado no fim", () => {
  assert.deepEqual(ranking(data, "gdp", 2024).map(r => [r.code, r.position]), [["USA", 1], ["BRA", 2], ["MEX", 2]]);
  const last = ranking(data, "gdp", 2025);
  assert.deepEqual(last.map(r => [r.code, r.position]), [["BRA", 1], ["USA", null], ["MEX", null]]);
  assert.deepEqual([last[0].average, last[1].average], [3, null]);
});

test("Brasil aparece em qualquer grupo e a média exige cinco anos", () => {
  assert.deepEqual(ranking(data, "gdp", 2024, "advanced").map(r => r.code), ["USA", "BRA"]);
  assert.equal(ranking(data, "gdp", 2024)[1].average, null);
});
