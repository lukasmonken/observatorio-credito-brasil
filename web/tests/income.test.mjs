import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deposits, gradual, installments, ladder, payments, reference, yearlyIncome } from "../src/income.js";
import { monthlyRates } from "../src/calculator.js";
import { impliedHistory, impliedInflation, yearlyInflation } from "../src/treasury-direct.js";

const base = JSON.parse(readFileSync(new URL("../../data/extensions/treasury_direct.json", import.meta.url)));
const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, a + " " + b);
const title = (kind, last, price) => ({ kind, maturity: last + "-12-15", buy_price: price });
const item = (first, last, price) => ({ first, last, price, least: 1 });

test("Valor de referência acompanha o IPCA desde julho de 2000", () => {
  // Valor oficial do título em 15/01/2010, com o IPCA até dezembro de 2009.
  near(reference(monthlyRates(433, []).filter(r => r.date <= "2009-12-01")), 1868.94, 0.01);
});

test("Parcelas: valor bruto, imposto sobre o rendimento e datas", () => {
  const i = installments(title("Tesouro Educa+", 2034, 3000), 4800, 4.5, "2026-12-23");
  assert.deepEqual([i.first, i.last, i.net.length, i.gross], [2030, 2034, 60, 80]);
  // Primeira parcela em 15/01/2030, a 1.119 dias: 80 − 15% × (80 − 50 ÷ 1,045^3,0637).
  near(i.net[0], 80 - 0.15 * (80 - 50 / 1.045 ** (1119 / 365.25)), 1e-9);
  assert.equal(i.least, i.net.at(-1));
  // Sem ganho, não há imposto.
  assert.equal(installments(title("Tesouro Educa+", 2034, 9000), 4800, 0.01, "2026-12-23").net[0], 80);
});

test("Combinação cobre todos os anos e respeita a preferência", () => {
  const items = [item(2030, 2034, 10), item(2035, 2039, 9), item(2030, 2049, 40), item(2033, 2049, 12), item(2040, 2049, 25)];
  const cheap = ladder(items, 2030, 2049, false), even = ladder(items, 2030, 2049, true);
  assert.deepEqual([cheap.cost, cheap.extra], [22, 2]);
  assert.deepEqual([even.cost, even.extra], [40, 0]);
  assert.equal(ladder(items, 2029, 2049, false), null);
  assert.equal(ladder(items, 2030, 2050, false), null);
  // Quem começa antes do ano pedido fica fora.
  assert.equal(ladder(items, 2031, 2034, false), null);
});

test("Com os títulos publicados, nenhum mês fica abaixo da renda pedida", () => {
  const items = base.titles.filter(t => t.offered && payments[t.kind]).map(t => installments(t, 4800, 4.5, base.date));
  const from = Math.min(...items.map(i => i.first)) + 5, until = Math.max(...items.map(i => i.last));
  for (const even of [false, true]) {
    const plan = ladder(items, from, until, even), flow = yearlyIncome(plan.list, 1000);
    assert.equal(flow.length, until - from + 1);
    assert.ok(flow.every(r => r.income >= 1000 - 1e-6 && r.titles >= 1));
    // Um ano com um só título paga pouco mais que o mínimo. Só o imposto muda.
    assert.ok(flow.filter(r => r.titles === 1).every(r => r.income < 1160));
  }
  assert.ok(ladder(items, from, until, false).cost <= ladder(items, from, until, true).cost);
  assert.ok(ladder(items, from, until, false).extra >= ladder(items, from, until, true).extra);
});

test("Guardar por mês: um depósito equivale a investir hoje, e a soma confere com cada compra", () => {
  const t = { ...title("Tesouro Educa+", 2034, 3000), buy_rate: 7 }, whole = installments(t, 4800, 4.5, "2026-12-23");
  const one = gradual(t, 4800, 4.5, "2026-12-23", 1);
  near(one.price / one.least, whole.price / whole.least, 1e-9);
  const two = gradual(t, 4800, 4.5, "2026-12-23", 2), later = 3000 * 1.07 ** (1 / 12), second = installments({ ...t, buy_price: later }, 4800, 4.5, "2027-01-23");
  near(two.net[59], whole.net[59] / 3000 + second.net[59] / later, 1e-12);
  near(two.amount, 1 / 3000 + 1 / later, 1e-12);
  assert.deepEqual([deposits("2026-12-23", 2026), deposits("2026-12-23", 2027), deposits("2027-01-04", 2027), deposits("2026-12-23", 2035)], [0, 12, 11, 108]);
});

test("Histórico da inflação implícita escolhe o prazo mais próximo em cada mês", () => {
  const rows = [["2026-11-30", "2029-01-01", 13.72, "2029-05-15", 7], ["2026-12-23", "2029-01-01", 13.47, "2029-05-15", 6.92], ["2026-12-23", "2032-01-01", 13.79, "2032-08-15", 7.39]];
  const [first, last] = impliedHistory(rows, 5);
  assert.deepEqual([first.title, last.title, last.pair], ["Prefixado 2029", "Prefixado 2032", "IPCA+ 2032"]);
  near(last.value, 5.9596, 0.0001);
  assert.equal(impliedHistory(rows, 3)[1].title, "Prefixado 2029");
  const year = yearlyInflation(Array.from({ length: 13 }, (_, i) => ({ date: (i < 12 ? "2025-" + String(i + 1).padStart(2, "0") : "2026-01") + "-01", rate: 1 })));
  assert.deepEqual(year.map(r => r.date), ["2025-12-31", "2026-01-31"]);
  near(year[0].value, 100 * (1.01 ** 12 - 1), 1e-9);
});

test("Inflação implícita usa o IPCA+ do mesmo tipo e de prazo parecido", () => {
  const t = (kind, maturity, buy_rate) => ({ kind, maturity, buy_rate });
  const list = [t("Tesouro IPCA+", "2032-08-15", 7.39), t("Tesouro IPCA+", "2040-08-15", 7.22), t("Tesouro IPCA+ com Juros Semestrais", "2032-01-01", 5)];
  const r = impliedInflation(t("Tesouro Prefixado", "2032-01-01", 13.79), list);
  near(r.value, 5.9596, 0.0001);
  assert.equal(r.pair, list[0]);
  assert.equal(impliedInflation(t("Tesouro Prefixado", "2036-01-01", 13), list), null);
  assert.equal(impliedInflation(list[0], list), null);
});
