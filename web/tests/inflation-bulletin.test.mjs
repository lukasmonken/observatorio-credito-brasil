import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { indexRows } from "../src/bulletin-data.js";
import { inflationHtml } from "../src/bulletin-pdf.js";
import { themeEdition } from "../src/complete-pdf.js";
import { buildInflation, inflationEditions } from "../src/inflation-bulletin.js";
import { monthDate, monthNumber } from "../src/model.js";
import { readShare } from "../src/share.js";

const read = name => JSON.parse(readFileSync(new URL("../generated/" + name, import.meta.url)));
const site = read(read("site.json").data), dataset = read(site.inflation_files["7060"].file), index = indexRows(site.rows), months = inflationEditions(site.rows, dataset);
const near = (a, b, limit) => assert.ok(Math.abs(a - b) <= limit, a + " " + b);
const sum = list => list.reduce((a, b) => a + b, 0);

test("Cada edição fecha com o IPCA do mês e não tem texto quebrado", () => {
  assert.equal(months.length, 12);
  for (const month of months) {
    const bulletin = buildInflation(index, dataset, month), [ipca] = bulletin.prices;
    // O resumo vem do Banco Central, e o detalhe, do IBGE. São coletas separadas, então cada um é conferido na própria base.
    const bank = index.get(433).get(month), ibge = dataset.rows.find(r => r[0] === month && r[1] === "1" && dataset.categories[r[2]].level === 0);
    assert.deepEqual([ipca.month, ipca.year, ipca.twelve], [bank.original, bank.inflation_ytd, bank.inflation12]);
    assert.deepEqual(["month", "year", "twelve", "weight"].map(key => bulletin.general[key]), ibge.slice(3, 7));
    assert.equal(bulletin.groups.length, 9);
    near(sum(bulletin.groups.map(g => g.weight)), 100, 0.01);
    near(sum(bulletin.groups.map(g => g.points)), bulletin.general.month, 0.02);
    for (const g of bulletin.groups) if (g.parts.length) { near(sum(g.parts.map(p => p.weight)), g.weight, 0.01); near(sum(g.parts.map(p => p.points)), g.points, 0.01); }
    assert.ok(bulletin.groups.every((g, i, all) => !i || all[i - 1].points >= g.points));
    assert.ok(bulletin.regions.length > 10 && bulletin.regions.every((r, i, all) => !i || all[i - 1].twelve >= r.twelve));
    for (const { up, down } of Object.values(bulletin.products)) {
      assert.ok(up.length <= 8 && down.length <= 8);
      assert.ok(up.every(r => (r.points ?? r.change) > 0) && down.every(r => (r.points ?? r.change) < 0));
    }
    assert.equal(bulletin.months[0].date, month);
    assert.ok(bulletin.charts.length === 6 && bulletin.charts.every(c => c.points.length === 121 && c.points.at(-1).date === month));
    // O fim da linha do gráfico repete o número da tabela de grupos.
    for (const c of bulletin.charts.slice(2)) assert.equal(c.points.at(-1).value, bulletin.groups.find(g => c.title.startsWith(g.name)).twelve);
    assert.ok(!/undefined|NaN|null|Infinity/.test(inflationHtml(bulletin, { asOf: "2026-12-31", font: "" })), month);
  }
});

const categories = { 0: { name: "Índice geral", level: 0 }, 1: { name: "1.Alimentação e bebidas", level: 1 }, 2: { name: "2.Habitação", level: 1 }, 5: { name: "5.Transportes", level: 1 }, 6: { name: "6.Saúde e cuidados pessoais", level: 1 },
  11: { name: "1101002.Arroz", level: 4 }, 12: { name: "5101001.IPVA", level: 4 } };
const sample = changes => ({ categories, locations: { 1: { name: "Brasil" } }, rows: Object.entries({ 0: 1, 1: 1, 2: 1, 5: 1, 6: 1, 11: 1, 12: 1, ...changes }).map(([id, v]) => ["2026-05-01", "1", id, v, v, v, id === "0" ? 100 : 25]) });
const series = (month, before, twelve) => indexRows([433, 188, 189].flatMap(code => [{ code, date: "2026-05-01", original: month, inflation_ytd: month, inflation12: twelve }, { code, date: "2026-04-01", original: before, inflation_ytd: before, inflation12: twelve }]));

test("Frases acompanham o sinal e a posição em relação à meta", () => {
  const facts = (month, twelve, changes) => buildInflation(series(month, 0.4, twelve), sample(changes), "2026-05-01").facts;
  const high = facts(0.5, 4.82, { 12: -2 });
  assert.equal(high[0], "O IPCA subiu 0,50% em maio de 2026. No mês anterior, a variação foi de 0,40%.");
  assert.equal(high[1], "Em 12 meses, a inflação foi de 4,82%, acima do limite de 4,5% da meta.");
  assert.equal(high[3], "De cada 100 itens pesquisados, 50 ficaram mais caros no mês.");
  assert.equal(high[4], "Entre os itens mais consumidos, a maior alta do mês foi de arroz (+1,00%) e a maior queda, de IPVA (\u22122,00%).");
  const low = facts(-0.3, 1.2, { 1: -1, 2: -1, 5: -1, 6: -1, 11: -1, 12: -1 });
  assert.match(low[0], /^O IPCA caiu 0,30%/);
  assert.match(low[1], /abaixo do piso de 1,5% da meta/);
  assert.equal(low[2], "Nenhum grupo puxou o índice para cima no mês.");
  assert.match(facts(0, 4.5, {})[0], /^O IPCA ficou estável em maio/);
  assert.match(facts(0, 4.5, {})[1], /dentro do intervalo da meta/);
});

test("Com o detalhe ou o Banco Central atrasado, seguem 12 edições, e o link guarda a escolhida", () => {
  const before = monthDate(monthNumber(months.at(-1)) - 1), expected = [...months.slice(1), before];
  const late = { ...dataset, rows: dataset.rows.filter(r => r[0] !== months[0]) };
  assert.deepEqual(inflationEditions(site.rows, late), expected);
  assert.deepEqual(inflationEditions(site.rows.filter(r => !(r.code === 433 && r.date === months[0])), dataset), expected);
  assert.deepEqual(inflationEditions([], dataset), []);
  // O boletim completo do mês novo leva a última edição com detalhe.
  assert.equal(themeEdition(inflationEditions(site.rows, late), months[0]), months[1]);
  for (const month of expected) assert.ok(!/undefined|NaN|null|Infinity/.test(inflationHtml(buildInflation(index, late, month), { asOf: "2026-12-31", font: "" })), month);
  const { state } = readShare("#bulletin?v=1&bulletin-view=inflacao&bulletin-inflation=" + months[2]);
  assert.deepEqual([state["bulletin-view"], state["bulletin-inflation"]], ["inflacao", months[2]]);
});
