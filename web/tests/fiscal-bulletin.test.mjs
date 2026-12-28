import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { indexRows } from "../src/bulletin-data.js";
import { chartSvg, fiscalHtml } from "../src/bulletin-pdf.js";
import { buildFiscal, fiscalEditions, percent } from "../src/fiscal-bulletin.js";

const read = name => JSON.parse(readFileSync(new URL("../generated/" + name, import.meta.url)));
const site = read("site.json"), base = read(site.extensions.public_accounts.file), index = indexRows(read(site.data).rows), months = fiscalEditions(base);
const near = (a, b, limit) => assert.ok(Math.abs(a - b) <= limit, a + " " + b);
const values = code => base.accounts.find(a => a.code === code).values;

test("As doze edições seguem o Tesouro, e as contas fecham em cada uma", () => {
  assert.equal(months.length, 12);
  assert.equal(months[0], base.dates.at(-1));
  for (const month of months) {
    const bulletin = buildFiscal(base, index, month), find = code => bulletin.main.find(r => r.code === code);
    for (const key of ["month", "year", "twelve", "before"]) {
      near(find("1")[key] - find("2")[key], find("3")[key], 1);
      near(find("3")[key] - find("4")[key], find("5")[key], 1);
    }
    // Os blocos somam o total. Só some da lista o que valeria 0,00.
    for (const [root, blocks] of [["1", bulletin.revenue], ["4", bulletin.expense]]) {
      near(blocks.reduce((t, b) => t + b.twelve, 0), find(root).twelve, 10);
      near(blocks.reduce((t, b) => t + b.share, 0), 100, 0.01);
      for (const b of blocks) if (b.rows.length) near(b.rows.reduce((t, r) => t + r.twelve, 0), b.twelve, 5);
    }
    assert.equal(bulletin.facts.length, 5);
    assert.ok(bulletin.debt.every(d => d.date <= month && d.values[0] === index.get(d.code).get(d.date).original));
    assert.ok(bulletin.charts.every(c => (c.points || c.lines[0].points).length === 121));
    const html = fiscalHtml(bulletin, { asOf: "2026-12-28", font: "" });
    assert.ok(!/undefined|NaN|null|Infinity/.test(html), month);
  }
});

test("Valores ficam em reais do mês da edição", () => {
  const month = "2026-03-01", i = base.dates.indexOf(month), bulletin = buildFiscal(base, index, month), row = bulletin.main.find(r => r.code === "4");
  near(row.month, values("4")[i], 1e-6);
  near(row.twelve, Array.from({ length: 12 }, (_, k) => values("4")[i - k] * base.factors[i - k] / base.factors[i]).reduce((a, b) => a + b, 0), 1e-6);
});

test("Variação que parte de quase zero não mostra número sem sentido", () => {
  assert.deepEqual([132635, 274.1, 55.8, -60].map(percent), ["> 999", "+274", "+55,8", "\u221260,0"]);
});

test("Frases acompanham o sinal do resultado e da variação", () => {
  const dates = Array.from({ length: 24 }, (_, i) => `${2024 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, "0")}-01`);
  const steps = (a, b) => dates.map((_, i) => i < 12 ? a : b), account = (code, name, a, b) => ({ code, name, values: steps(a, b) });
  const small = { dates, factors: dates.map(() => 1), accounts: [account("1", "RECEITA TOTAL", 1200, 1100), account("2", "TRANSF. POR REPARTIÇÃO DE RECEITA", 200, 200), account("3", "RECEITA LÍQUIDA", 1000, 900),
    account("4", "DESPESA TOTAL", 1100, 800), account("5", "RESULTADO PRIMÁRIO GOVERNO CENTRAL - ACIMA DA LINHA", -100, 100), account("9", "JUROS NOMINAIS", -50, -60), account("10", "RESULTADO NOMINAL DO GOVERNO CENTRAL", -150, 40)] };
  const { facts } = buildFiscal(small, new Map(), dates.at(-1));
  assert.equal(facts[0], "A receita líquida somou R$ 10,8 bi em 12 meses, queda de 10,0% em um ano, já descontada a inflação.");
  assert.equal(facts[2], "O resultado primário foi um superávit de R$ 1,2 bi. Um ano antes, houve déficit de R$ 1,2 bi.");
  assert.equal(facts.length, 4);
});

test("Gráfico com duas linhas nomeia cada uma e separa os valores finais", () => {
  const points = v => dates.map((date, i) => ({ date, value: v + i / 10 })), dates = Array.from({ length: 13 }, (_, i) => `${2025 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, "0")}-01`);
  const svg = chartSvg({ title: "T", lines: [{ name: "Uma", points: points(5) }, { name: "Duas", points: points(5.01) }] });
  assert.ok(svg.includes("Uma 6,20 em 01/2026, Duas 6,21 em 01/2026"));
  const [a, b] = [...svg.matchAll(/class="last" x="[^"]+" y="([^"]+)"/g)].map(m => Number(m[1]));
  assert.ok(Math.abs(a - b) >= 10.9);
});
