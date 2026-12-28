import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { monthlyRates } from "../src/calculator.js";
import { tools } from "../src/calculators.js";
import { heldToday, hiddenRate } from "../src/cash.js";
import { debtRules, paymentFor } from "../src/debt.js";
import { activeTopic } from "../src/extensions.js";
import { installment } from "../src/loan.js";
import { basketInflation, groups } from "../src/my-inflation.js";
import { rentRate } from "../src/rent.js";
import { reservePlan } from "../src/reserve.js";
import { realChange } from "../src/salary.js";
import { readShare, shareHash, toolKeys } from "../src/share.js";
import { compareDebt } from "../src/switch-debt.js";
import { amount, payOff, span } from "../src/tool-kit.js";

const near = (a, b, delta = 0.005) => assert.ok(Math.abs(a - b) <= delta, a + " ≠ " + b);
const read = name => JSON.parse(readFileSync(new URL("../generated/" + name, import.meta.url)));

test("dívida soma juros, desconta o pagamento e termina com a parcela que falta", () => {
  // 1.000 a 10%: 1.100 − 600 = 500; 550 − 550 = 0. Juros de 100 + 50.
  const plan = payOff(1000, () => 10, 600);
  assert.equal(plan.months, 2);
  near(plan.interest, 150);
  near(plan.paid, 1150);
  near(plan.rows[1].balance, 500);
  // Pagar só os juros nunca quita.
  assert.equal(payOff(1000, () => 8, 80).months, null);
});

test("cartão troca de taxa depois do primeiro mês e respeita o teto de 100% de juros", () => {
  const { rate, cap } = debtRules("card", 1000, 15, 8);
  assert.deepEqual([rate(1), rate(2), rate(30)], [15, 8, 8]);
  const idle = payOff(1000, rate, 0, { cap, limit: 24 });
  near(idle.rows[2].balance, 1000 * 1.15 * 1.08);
  near(idle.rows[24].balance, 2000);
  // Com o teto, mesmo um pagamento menor que os juros termina: 2.000 ÷ 50.
  assert.equal(payOff(1000, rate, 50, { cap }).months, 40);
  assert.equal(debtRules("overdraft", 1000, 8, 8).cap, Infinity);
});

test("pagamento para quitar em 12 meses segue as mesmas regras da simulação", () => {
  const card = debtRules("card", 3000, 16.11, 8.58), overdraft = debtRules("overdraft", 3000, 8, 8), low = debtRules("card", 3000, 2, 2);
  for (const { rate, cap } of [card, overdraft, low]) {
    const payment = paymentFor(3000, rate, 12, { cap });
    assert.equal(payOff(3000, rate, payment, { cap }).months, 12);
    // Um centavo a menos já não quita no prazo.
    assert.ok(payOff(3000, rate, payment - 0.01, { cap }).months > 12);
  }
  // Com taxa única e sem teto, é a parcela da tabela Price.
  near(paymentFor(3000, overdraft.rate, 12, { cap: overdraft.cap }), installment(3000, 8, 12), 0.01);
  // Com o rotativo só no primeiro mês e o teto de juros, fica bem abaixo da parcela com 16,11% o ano todo.
  near(paymentFor(3000, card.rate, 12, { cap: card.cap }), 438.57, 0.01);
});

test("troca de dívida mantém o saldo e acha os juros que empatam", () => {
  const same = compareDebt(500, 4, 36, 4);
  near(same.lower.payment, 500);
  near(same.lower.saved, 0);
  near(same.even, 4, 1e-6);
  const better = compareDebt(500, 4, 36, 3.5, 100);
  // 500 × (1 − 1,04^−36) ÷ 0,04
  near(better.balance, 9454.14);
  near(better.lower.payment, better.balance * 0.035 / (1 - 1.035 ** -36));
  near(better.lower.saved, 18000 - better.lower.payment * 36 - 100);
  assert.ok(better.faster.count < 36 && better.faster.saved > better.lower.saved);
  near(compareDebt(500, 4, 36, better.even, 100).lower.saved, 0);
  assert.equal(compareDebt(500, 4, 36, 5).faster, null);
  assert.equal(compareDebt(100, 1, 2, 0.5, 5000).even, null);
});

test("parcelas em dinheiro de hoje e juros escondidos", () => {
  near(heldToday(200, 2, 1, 1, false), 100 / 1.01 + 100 / 1.01 ** 2);
  near(heldToday(200, 2, 1, 0, false), 100 + 100 / 1.01);
  // O imposto de 22,5% reduz o rendimento e aumenta o valor necessário.
  near(heldToday(100, 1, 1, 1), 100 / (1 + 0.01 * 0.775));
  near(hiddenRate(heldToday(1000, 10, 2, 1, false), 1000, 10, 1), 2, 1e-6);
  assert.equal(hiddenRate(1000, 1000, 10, 1), 0);
  assert.equal(hiddenRate(1000, 1100, 1, 0), null);
  assert.equal(hiddenRate(100, 1000, 2, 0), null);
});

test("reserva para no primeiro mês que alcança a meta", () => {
  assert.equal(reservePlan(6000, 0, 500, 0).months, 12);
  assert.equal(reservePlan(6000, 6000, 500, 1).months, 0);
  assert.equal(reservePlan(6000, 0, 500, 1).months, 12);
  assert.equal(reservePlan(30000, 0, 500, 1).months < 60, true);
  assert.equal(reservePlan(1e9, 0, 1, 0).months, null);
});

test("salário e aluguel usam os meses certos", () => {
  const rates = Array.from({ length: 14 }, (_, i) => ({ date: new Date(Date.UTC(2025, i, 1)).toISOString().slice(0, 10), rate: i + 1 }));
  const change = realChange(1000, 1100, rates, "2025-01-01", "2025-02-01");
  near(change.needed, 1000 * 1.01 * 1.02);
  near(change.real, 100 * (1100 / 1030.2 - 1));
  // Reajuste em janeiro de 2026: janeiro a dezembro de 2025.
  near(rentRate(rates, "2026-01-01"), 100 * (rates.slice(0, 12).reduce((f, r) => f * (1 + r.rate / 100), 1) - 1));
  assert.equal(rentRate(rates, "2025-12-01"), null);
  // IPCA de 2024: 4,83% no ano, segundo o IBGE. IGP-M de 2023: −3,18%, segundo a FGV.
  const data = read(read("site.json").data), series = code => monthlyRates(code, data.rows.filter(r => r.code === code));
  near(rentRate(series(433), "2025-01-01"), 4.83);
  near(rentRate(series(189), "2024-01-01"), -3.18, 0.011);
});

test("minha inflação pondera pelos gastos e com os pesos iguais repete o grupo", () => {
  const one = basketInflation([100, 0], [[10, 10], [1, 1]]);
  near(one.rate, 21);
  near(one.before, 100 / 1.21);
  const both = basketInflation([110, 100], [[10], [0]]);
  near(both.before, 200);
  near(both.rate, 5);
  near(both.path.at(-1), both.rate);
  near(both.parts.reduce((a, p) => a + p.more, 0), both.total - both.before);
  // Com os pesos do IBGE no início, o resultado é o próprio índice geral do mês.
  const table = JSON.parse(readFileSync(new URL("../../data/inflation/7060.json", import.meta.url)));
  // O arquivo guarda só os últimos 36 meses. Um mês fixo sairia dele.
  const month = table.rows.reduce((last, r) => r[0] > last ? r[0] : last, ""), rows = table.rows.filter(r => r[0] === month && r[1] === "1");
  const level = n => rows.filter(r => table.categories[r[2]].level === n).sort((a, b) => Number(a[2]) - Number(b[2]));
  const parts = level(1);
  assert.equal(parts.length, groups.length);
  near(basketInflation(parts.map(r => r[6] * (1 + r[3] / 100)), parts.map(r => [r[3]])).rate, level(0)[0][3], 0.011);
});

test("textos de prazo e valores vazios", () => {
  assert.deepEqual([1, 14, 24, 27].map(span), ["1 mês", "14 meses", "2 anos", "2 anos e 3 meses"]);
  assert.deepEqual(["", "0", "0,00", "1.500,50", "abc", "-1"].map(amount), [0, 0, 0, 1500.5, null, null]);
});

test("cada calculadora abre na própria página e leva só os campos dela no link", () => {
  assert.equal(tools.length, 17);
  assert.deepEqual(tools.map(t => t.view).sort(), Object.keys(toolKeys).sort());
  for (const { view } of tools) {
    const hash = shareHash("calculators", { "calculators-view": view, "debt-value": "9.000,00", "rent-value": "800,00" });
    assert.equal(readShare(hash).state["calculators-view"], view);
    assert.equal(hash.includes("debt-value"), view === "debt");
    if (view !== "calculator") assert.equal(activeTopic("calculators", { "calculators-view": view }).key, view);
  }
  assert.equal(shareHash("calculators", { "debt-value": "9.000,00" }), "#calculators");
  assert.equal(readShare("#calculators?v=1&calculators-view=constructor").state["calculators-view"], undefined);
  assert.equal(readShare("#calculators?v=1&calculators-view=basket&basket-school=").state["basket-school"], "");
  assert.equal(readShare("#calculators?v=1&calculators-view=basket&basket-food=<b>").state["basket-food"], undefined);
});
