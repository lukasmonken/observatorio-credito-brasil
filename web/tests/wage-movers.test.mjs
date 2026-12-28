import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { monthlyRates } from "../src/calculator.js";
import { priceLevels, realWages, wageRaises } from "../src/minimum-wage.js";
import { accumulated, cleanName, commonWeight, movers, searchItems } from "../src/price-movers.js";
import { readShare, shareHash } from "../src/share.js";

const near = (a, b, delta = 0.005) => assert.ok(Math.abs(a - b) <= delta, a + " ≠ " + b);
const file = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const months = n => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2025, i, 1)).toISOString().slice(0, 10));

test("salário real usa os preços do mês anterior", () => {
  const dates = months(4), levels = priceLevels(dates.map(date => ({ date, rate: 10 })));
  assert.equal(levels.get("2024-12-01"), 1);
  // Março, em reais de abril: preços sobem de fevereiro (1,21) a março (1,331).
  const rows = realWages(dates, [100, 100, 100, 133.1], levels, dates[0], dates[3]);
  near(rows[0].real, 133.1);
  near(rows[2].real, 110);
  near(rows[3].real, 133.1);
  const [raise] = wageRaises(dates, [100, 100, 100, 133.1], levels);
  assert.deepEqual([raise.date, raise.inflation], ["2025-04-01", null]);
});

test("reajustes de 2025 e 2026 batem com o INPC oficial", () => {
  const wage = file("../../data/extensions/minimum_wage.json"), data = file("../generated/" + file("../generated/site.json").data);
  const levels = priceLevels(monthlyRates(188, data.rows.filter(r => r.code === 188)));
  const raises = new Map(wageRaises(wage.dates, wage.series[wage.code], levels).map(r => [r.date, r]));
  // INPC de 2024: 4,77%. INPC de 2025: 3,90%.
  near(raises.get("2025-01-01").inflation, 4.77);
  const last = raises.get("2026-01-01");
  assert.equal(last.wage, 1621);
  near(last.raise, 6.79);
  near(last.inflation, 3.9);
  near(last.real, 2.78);
});

const row = (date, id, monthly, annual, weight) => [date, "1", id, monthly, null, annual, weight];
const sample = { name: "IPCA", categories: { 0: { name: "Índice geral", level: 0 }, 1: { name: "1101002.Arroz", level: 4 }, 2: { name: "1103028.Tomate", level: 4 },
  3: { name: "2104008.Detergente", level: 4 }, 4: { name: "5104001.Gasolina", level: 4 }, 5: { name: "1106004.Abacate", level: 4 }, 6: { name: "11.Alimentação no domicílio", level: 2 } },
rows: [row("2025-01-01", "0", 1, 5, 100), row("2025-01-01", "1", -2, -10, 0.5), row("2025-01-01", "2", 10, 50, 0.3), row("2025-01-01", "3", 0, 2, 0.1),
  row("2025-01-01", "4", 3, 8, 5), row("2025-01-01", "5", 9, 90, 0.001), row("2025-01-01", "6", 1, 6, 15), row("2025-02-01", "2", 10, null, 0.3),
  ["2025-01-01", "3550308", "1", 99, 99, 99, 1]] };

test("altas e quedas respeitam recorte, peso e localidade", () => {
  const names = (...args) => movers(sample, "2025-01-01", ...args).map(r => r.name);
  assert.deepEqual(names("market", "annual", true), ["Tomate", "Detergente", "Arroz"]);
  assert.deepEqual(names("food", "annual", false), ["Abacate", "Tomate", "Arroz"]);
  assert.deepEqual(names("all", "monthly", true), ["Tomate", "Gasolina", "Detergente", "Arroz"]);
  assert.deepEqual(movers(sample, "2025-02-01", "all", "annual", false), []);
  near(accumulated(sample, "2", "2025-02-01").at(-1).value, 21);
});

test("procura ignora acentos e prefere o nome exato", () => {
  const items = ["Pão francês", "Pão doce", "Camarão", "Mamão"].map((name, i) => ({ name, weight: i }));
  assert.equal(searchItems(items, "PAO FRANCES")[0].name, "Pão francês");
  assert.deepEqual(searchItems(items, "mao").map(r => r.name), ["Mamão"]);
  assert.deepEqual(searchItems(items, " "), []);
  assert.equal(cleanName("1201048.Cerveja"), "Cerveja (fora de casa)");
  assert.equal(cleanName("1101073.Feijão - carioca (rajado)"), "Feijão carioca (rajado)");
});

test("base oficial tem itens suficientes e nomes únicos no mês mais novo", () => {
  for (const table of ["7060", "7062"]) {
    const dataset = file("../../data/inflation/" + table + ".json"), date = dataset.rows.reduce((a, r) => r[0] > a ? r[0] : a, "");
    const market = movers(dataset, date, "market", "annual", true), all = movers(dataset, date, "all", "monthly", false);
    assert.ok(market.length > 60 && market.every(r => r.weight >= commonWeight), table);
    assert.equal(new Set(all.map(r => r.name)).size, all.length, table);
  }
});

test("link guarda a procura e recusa texto estranho", () => {
  const state = { "inflation-view": "movers", "movers-item": "Feijão carioca (rajado)" };
  assert.equal(readShare(shareHash("inflation", state)).state["movers-item"], state["movers-item"]);
  assert.equal(readShare("#inflation?v=1&movers-item=%3Cb%3E").state["movers-item"], undefined);
});
