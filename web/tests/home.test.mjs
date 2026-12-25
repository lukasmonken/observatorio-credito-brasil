import test from "node:test";
import assert from "node:assert/strict";
import { aheadYears, breakEvenRent, compareHome, financing, parsePercent, yearly } from "../src/home.js";
import { installment } from "../src/loan.js";
import { readShare } from "../src/share.js";

const base = { price: 500000, down: 100000, rent: 2732.29, years: 30, system: "sac", rate: 11.68, tr: 1.2,
  inflation: 5, growth: 5, invest: 10, costs: 5, upkeep: 0.5, fees: 100 };

test("patrimônios iguais aos do cálculo independente", () => {
  const at = (inputs, year) => { const { buy, rent } = compareHome(inputs).timeline[year - 1]; return [buy.toFixed(2), rent.toFixed(2)]; };
  assert.deepEqual(at(base, 10), ["315549.06", "361159.88"]);
  assert.deepEqual(at({ ...base, system: "price" }, 30), ["651051.38", "743644.16"]);
  assert.deepEqual(at({ price: 300000, down: 60000, rent: 2500, years: 15, system: "price", rate: 9.5, tr: 0, inflation: 4,
    growth: 2, invest: 8, costs: 4, upkeep: 1, fees: 80 }, 15), ["292755.49", "123689.49"]);
});

test("sem taxas, a conta é de cabeça", () => {
  const zero = { price: 120000, down: 0, rent: 400, years: 10, system: "sac", rate: 0, tr: 0, inflation: 0, growth: 0, invest: 0, costs: 0, upkeep: 0, fees: 0 };
  const { timeline } = compareHome(zero);
  assert.ok(Math.abs(timeline[0].buy - 12000) < 1e-6 && Math.abs(timeline[0].rent - 7200) < 1e-6);
  // Quem aluga por mais que a parcela não investe, e quem compra guarda a diferença.
  const dear = compareHome({ ...zero, rent: 1500 }).timeline[0];
  assert.ok(Math.abs(dear.buy - 18000) < 1e-6 && dear.rent === 0);
});

test("financiamento quita a dívida e confere com a tabela Price sem TR", () => {
  for (const system of ["sac", "price"]) for (const tr of [0, 2]) assert.equal(financing(400000, 11, tr, 360, system).at(-1).balance, 0);
  const rate = 100 * (1.01 ** 12 - 1), price = financing(100000, rate, 0, 120, "price"), sac = financing(120000, rate, 0, 120, "sac");
  assert.ok(price.every(r => Math.abs(r.payment - installment(100000, 1, 120)) < 1e-6));
  assert.ok(Math.abs(sac[0].payment - 2200) < 1e-6 && Math.abs(sac.at(-1).payment - 1010) < 1e-6);
});

test("aluguel de equilíbrio iguala os patrimônios", () => {
  for (const horizon of [5, 10, 30]) {
    const { buy, rent } = compareHome({ ...base, rent: breakEvenRent(base, horizon) }).timeline[horizon - 1];
    assert.ok(Math.abs(buy - rent) < 1, String(horizon));
  }
  assert.equal(breakEvenRent({ ...base, growth: 40 }, 10), null);
});

test("trechos à frente, percentuais e links", () => {
  assert.deepEqual(aheadYears([0, 1, 1, 0, 1].map((x, i) => ({ year: i + 1, buy: x, rent: 0 }))), [[2, 3], [5, 5]]);
  assert.deepEqual(["0", "10,5", "10.5%", "51", "-1", "", "x"].map(v => parsePercent(v)), [0, 10.5, 10.5, null, null, null, null]);
  assert.ok(Math.abs(yearly(Array(24).fill(1)) - 100 * (1.01 ** 12 - 1)) < 1e-9);
  assert.deepEqual(readShare("#activity?v=1&home-price=300.000&home-rate=%3Cb%3E&home-tr=1%2C2").state, { "home-price": "300.000", "home-tr": "1,2" });
});
