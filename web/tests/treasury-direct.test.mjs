import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { holdToMaturity } from "../src/bonds.js";
import { choose, rateBefore, rateText, titleId, titleName } from "../src/treasury-direct.js";
import { readShare, shareHash } from "../src/share.js";

const base = JSON.parse(readFileSync(new URL("../../data/extensions/treasury_direct.json", import.meta.url)));
const number = v => v.toFixed(2).replace(".", ",");

test("Valor no vencimento confere com um cálculo dia a dia feito em Python", () => {
  const cases = [
    [{ kind: "Tesouro Prefixado", buy_rate: 13.47, buy_price: 777.06, maturity: "2029-01-01" }, 1000, [1286.90, 43.04, 4.61, 1239.26]],
    [{ kind: "Tesouro IPCA+", buy_rate: 7.39, maturity: "2032-08-15" }, 1000, [1950.84, 142.63, 16.07, 1792.15]],
    [{ kind: "Tesouro Selic", buy_rate: 0.11, maturity: "2031-03-01" }, 50000, [86137.26, 5420.59, 472.52, 80244.15]],
  ];
  for (const [title, value, expected] of cases) {
    const r = holdToMaturity(title, value, { selic: 13.75, ipca: 4.82 }, "2026-12-23");
    [r.gross, r.tax, r.fee, r.net].forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 0.011, title.kind + " " + v + " " + expected[i]));
  }
});

test("Tesouro Selic até R$ 10 mil não paga custódia, e o prazo define o imposto", () => {
  const at = (maturity, value) => holdToMaturity({ kind: "Tesouro Selic", buy_rate: 0, maturity }, value, { selic: 10, ipca: 4 }, "2026-01-01");
  assert.equal(at("2027-01-01", 5000).fee, 0);
  assert.ok(at("2027-01-01", 10000).fee > 0);
  assert.deepEqual(["2026-06-30", "2026-07-01", "2026-12-27", "2026-12-28", "2027-12-22", "2027-12-23"].map(d => at(d, 1000).rate), [22.5, 20, 20, 17.5, 17.5, 15]);
});

test("Nome, taxa e mês anterior de cada tipo de título", () => {
  const t = (kind, maturity) => ({ kind, maturity });
  assert.equal(titleName(t("Tesouro Renda+", "2049-12-15")), "Tesouro Renda+ 2030");
  assert.equal(titleName(t("Tesouro Educa+", "2031-12-15")), "Tesouro Educa+ 2027");
  assert.equal(titleName(t("Tesouro IPCA+ com Juros Semestrais", "2037-05-15")), "Tesouro IPCA+ com juros semestrais 2037");
  assert.equal(rateText(t("Tesouro Selic"), -0.02, number), "Selic − 0,02%");
  assert.equal(rateText(t("Tesouro Prefixado"), 13.5, number), "13,50%");
  assert.equal(rateText(t("Tesouro IPCA+ com Juros Semestrais"), 7, number), "IPCA + 7,00%");
  assert.deepEqual(rateBefore({ history: [["2025-12-30", 7, 1], ["2026-12-30", 8, 1]] }, "2027-01-04", 1), { month: "2026-12-01", rate: 8 });
  assert.deepEqual(rateBefore({ history: [] }, "2026-12-23", 12), { month: "2025-12-01", rate: null });
});

test("Lista à venda tem os três tipos principais e identificadores únicos", () => {
  const all = choose(base.titles, "all", "all"), sale = choose(base.titles, "offered", "main");
  assert.equal(all.length, base.titles.length);
  assert.equal(new Set(all.map(titleId)).size, all.length);
  assert.ok(sale.length && sale.every(t => t.offered && !/Renda|Educa/.test(t.kind)));
  for (const t of all) {
    const state = { "inflation-view": "direct", "direct-title": titleId(t) };
    assert.equal(readShare(shareHash("inflation", state)).state["direct-title"], titleId(t));
  }
});
