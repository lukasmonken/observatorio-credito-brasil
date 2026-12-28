import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { coversAccountingChange, monthlyTrend } from "../src/credit-context.js";
import { treasuryExport, treasurySeries } from "../src/treasury.js";
import { focusExport } from "../src/focus.js";
import { concessionRows, concessionExport } from "../src/concessions.js";
import {
  rebase,
  number,
  monthDate,
  monthNumber,
  periodPresets,
  periodRows,
  lagPairs,
  pearson,
  rollingPearson,
  subtract,
  compareCollections,
  health,
  seriesFreshness,
  priceBaseMonth,
  timeTreatment,
  latestMonthlyReading,
  lastChanges,
  changeCount,
  csv,
  readable,
  axisScale,
  decimalText, uncertainty } from "../src/model.js";
// Quando deepEqual falha em listas longas, o relatório do Node pode ocupar gigabytes.
// Comparar linha a linha e parar na primeira diferença.
function sameRows(actual, expected) {
  assert.equal(actual.length, expected.length);
  for (const [i, row] of expected.entries()) assert.deepEqual(actual[i], row, "Linha " + i);
}
const config = JSON.parse(
  await readFile(new URL("../generated/site.json", import.meta.url)),
);
test("Cores de pressão da dívida distinguem direção, estabilidade e ausência", () => {
  for (const code of [21084, 29034, 29037]) {
    assert.equal(monthlyTrend(code, 0.14).tone, "adverse");
    assert.equal(monthlyTrend(code, -0.05).tone, "favorable");
    assert.equal(monthlyTrend(code, 0).tone, "neutral");
    assert.equal(monthlyTrend(code, null), null);
  }
  for (const change of [-0.25, 0, 0.25]) assert.equal(monthlyTrend(432, change).tone, "neutral");
  assert.equal(monthlyTrend(21084, -1e-12).value, 0);
});
test("A linha de janeiro de 2025 depende da série, da medida e do intervalo", () => {
  const rows = [
    {date:"2024-12-01", original:3, diff_pp:null},
    {date:"2025-01-01", original:3.1, diff_pp:0.1},
    {date:"2025-02-01", original:3.2, diff_pp:0.1},
  ];
  for (const code of [21082,21083,21084]) {
    assert.ok(coversAccountingChange(code, rows, "original"));
    assert.ok(!coversAccountingChange(code, rows, "diff_pp"));
    assert.ok(!coversAccountingChange(code, rows.slice(1), "original"));
    assert.ok(!coversAccountingChange(code, rows.slice(0,1), "original"));
  }
  for (const code of [20539,29034,29037,432]) assert.ok(!coversAccountingChange(code, rows, "original"));
});
const data = JSON.parse(
  await readFile(new URL("../generated/" + config.data, import.meta.url)),
);
const revisions = JSON.parse(
  await readFile(new URL("../generated/" + data.history_file.file, import.meta.url)),
);
test("A base inicial traz só a última comparação e aponta o histórico completo", () => {
  const last = data.history_meta.comparisons.at(-1).snapshot_id;
  assert.deepEqual(config.history, data.history_file);
  assert.equal(revisions.schema_version, 1);
  assert.equal(revisions.snapshot_id, data.manifest.snapshot_id);
  assert.ok(data.history.every(e => e.snapshot_id === last));
  assert.equal(data.history.length, revisions.events.filter(e => e.snapshot_id === last).length);
  assert.deepEqual(lastChanges(data.history, data.history_meta), lastChanges(revisions.events, data.history_meta));
});
test("O mês-base depende da deflação aplicada a cada série", () => {
  const base = { price_base_month: "2026-11-01" };
  const income = { measure_type: "income_real", income_price_base: "2026-09" };
  assert.equal(priceBaseMonth(income, base), "2026-09");
  assert.equal(priceBaseMonth({ ...income, income_price_base: null }, base), "Indisponível");
  assert.equal(priceBaseMonth({ allowed_transforms: ["real_yoy_pct"] }, base), "2026-11");
  assert.equal(priceBaseMonth({ allowed_transforms: ["real"] }, {}), "Indisponível");
  assert.equal(priceBaseMonth({ allowed_transforms: ["original", "diff_pp"] }, base), "Não se aplica");
});
test("Referências mensais, trimestres e fechamentos diários têm tratamentos distintos", () => {
  assert.match(timeTreatment({ frequency: "Q" }), /trimestre inteiro/);
  assert.match(timeTreatment({ frequency: "M", reference_period: "trimestre móvel" }), /dois meses/i);
  assert.match(timeTreatment({ frequency: "M" }), /mensal preservada/);
  assert.match(timeTreatment({ frequency: "D" }), /Última observação/);
});
const parity = JSON.parse(
  await readFile(new URL("../generated/parity.json", import.meta.url)),
);
// Limite absoluto em pontos percentuais. Datas, insumos, exportação e exibição são exatos.
const focusTolerance = 1e-13;
test("Focus confere cada pesquisa com a composição decimal independente e o CSV", () => {
  const { rows } = data.focus;
  const csvRows = focusExport(rows, data.focus);
  assert.ok(parity.focus.length > 0);
  assert.equal(rows.length, parity.focus.length);
  assert.equal(csvRows.length, rows.length);
  for (const [i, expected] of parity.focus.entries()) {
    const row = rows[i], exported = csvRows[i];
    const { values, display, ...inputs } = expected;
    const date = expected.survey_date;
    assert.equal(row.date, date.slice(0, 7) + "-01");
    for (const [key, value] of Object.entries(inputs))
      assert.deepEqual(row[key], value, date + " · " + key);
    for (const key of ["survey_date", "window_start", "window_end", "initial_target", "business_days"])
      assert.equal(exported[key], inputs[key], date + " · CSV · " + key);
    assert.equal(exported.estimated_calendar, expected.estimated_calendar ? "Sim" : "Não");
    for (const key of ["nominal", "ipca", "real_rate"]) {
      const label = date + " · " + key;
      assert.ok(Number.isFinite(row[key]) && Number.isFinite(values[key]), label);
      const error = Math.abs(row[key] - values[key]);
      assert.ok(error <= focusTolerance, label + " · diferença de " + error + " p.p.");
      assert.equal(number(row[key]), display[key].replace("-", "−"), label + " · valor exibido");
      assert.equal(exported[key], row[key], label + " · precisão do CSV");
    }
  }
});
for (const c of parity.correlations)
  test(`Paridade Python: ${c.xc}/${c.yc}, lag ${c.lag}`, () => {
    const source = (code) =>
      data.rows
        .filter((r) => r.code === code)
        .map((r) => ({ date: r.date, value: r[c.metric] }));
    const pairs = lagPairs(source(c.xc), source(c.yc), c.lag, c.start, c.end);
    sameRows(pairs, c.pairs);
    const r = pearson(pairs);
    if (c.r === null) assert.equal(r, null);
    else assert.ok(Math.abs(r - c.r) < 1e-12);
  });
for (const [i, c] of parity.comparisons.entries())
  test("Revisões equivalentes ao Python " + i, () => {
    const sort = (rows) =>
      rows.sort(
        (a, b) =>
          String(a.code).localeCompare(String(b.code)) ||
          a.reference_date.localeCompare(b.reference_date),
      );
    sameRows(
      sort(
        compareCollections(revisions.events, data.history_meta, c.earlier, c.later),
      ),
      sort(c.expected),
    );
  });
test("Resumo mensal usa a medida do gráfico, inclui zero e respeita lacunas", () => {
  const rows = [
    { date: "2025-12-01", growth: -1, original: 500 },
    { date: "2026-01-01", growth: 0, original: 600 },
    { date: "2026-02-01", growth: null, original: 700 },
    { date: "2026-03-01", growth: 5, original: 800 },
  ];
  assert.deepEqual(latestMonthlyReading(rows.slice(0, 3), "growth"), { latest: rows[1], previous: rows[0] });
  assert.equal(latestMonthlyReading(rows, "growth").previous, null);
  assert.equal(latestMonthlyReading([rows[0], rows[3]], "growth").previous, null);
  assert.equal(latestMonthlyReading(rows, "missing"), null);
});

test("Contagem de mudanças distingue ausência de histórico e indicadores únicos", () => {
  const meta = { comparisons: [{ snapshot_id: "b" }] };
  const event = { code: 432, snapshot_id: "b" };
  assert.equal(changeCount(lastChanges([], { comparisons: [] })), "Sem comparação anterior");
  assert.equal(changeCount(lastChanges([], meta)), "Nenhuma alteração");
  assert.equal(changeCount(lastChanges([event, event, { code: 1, snapshot_id: "a" }], meta)), "1 indicador alterado");
  assert.equal(changeCount(lastChanges([event, { ...event, code: 2 }], meta)), "2 indicadores alterados");
});

test("Atualidade usa o fechamento e só alerta após a data limite", () => {
  const spec = { frequency: "M", max_lag_days: 100 };
  const window = {
    reference: "2026-09-01", end: "2026-09-30",
    deadline: "2026-12-28", basis: "Agenda BCB · famílias",
  };
  const status = (today) => seriesFreshness(spec, window.reference, today, window);
  assert.equal(status("2026-12-14").lag, 75);
  assert.equal(status("2026-12-28").status, "Dentro do limite");
  assert.equal(status("2026-12-29").status, "Acima do limite");
  assert.equal(seriesFreshness(spec, null, "2026-12-14", window).status, "Sem dados");
  assert.equal(seriesFreshness(spec, "2026-11-01", "2026-12-14", window).lag, 14);
  assert.equal(seriesFreshness(spec, "2024-02-01", "2024-03-01").lag, 1);
  assert.equal(seriesFreshness(spec, "2026-12-01", "2026-12-14").lag, 0);
  assert.equal(seriesFreshness({ ...spec, frequency: "Q" }, "2026-10-01", "2027-01-01").lag, 1);
});
test("Base 100 respeita recorte, ausência e zero", () => {
  const rows = [
    { date: "2020-01-01", original: 10 },
    { date: "2020-02-01", original: null },
    { date: "2020-03-01", original: 20 },
    { date: "2020-04-01", original: 40 },
  ];
  assert.deepEqual(
    rebase(periodRows(rows, "2020-02-01", "2020-04-01")).map((r) => r.base100),
    [null, 100, 200],
  );
  assert.deepEqual(
    rebase([{ original: 0 }, { original: 2 }]).map((r) => r.base100),
    [null, null],
  );
  assert.deepEqual(rebase([]), []);
  assert.throws(() => periodRows(rows, "2021", "2020"));
});
test("Defasagem usa mês calendário e não posição", () => {
  const x = [
      { date: "2020-01-01", value: 5 },
      { date: "2020-03-01", value: 8 },
    ],
    y = [
      { date: "2020-03-01", value: 2 },
      { date: "2020-04-01", value: 3 },
    ];
  assert.deepEqual(lagPairs(x, y, 1, "2020-01-01", "2020-12-01"), [
    { date: "2020-04-01", x: 8, y: 3 },
  ]);
  assert.throws(() => lagPairs(x, y, 25, "", ""));
  assert.equal(
    pearson(Array.from({ length: 12 }, () => ({ x: 1, y: 1 }))),
    null,
  );
  assert.equal(pearson([{ x: 1, y: 2 }]), null);
});
const monthlyDate = i => new Date(Date.UTC(2020, i, 1)).toISOString().slice(0, 10);
test("Correlação móvel confere com somas de produtos em todas as janelas", () => {
  const pairs = Array.from({ length: 65 }, (_, i) => ({
    date: monthlyDate(i), x: i % 7, y: (i * 3) % 11 - 5,
  }));
  for (const months of [12, 24, 36, 60]) {
    const rows = rollingPearson(pairs, pairs[0].date, pairs.at(-1).date, months);
    assert.equal(rows.length, pairs.length - months + 1);
    rows.forEach((row, i) => {
      const sample = pairs.slice(i, i + months);
      const sum = f => sample.reduce((total, p) => total + f(p), 0);
      const x = sum(p => p.x), y = sum(p => p.y);
      const expected = (months * sum(p => p.x * p.y) - x * y) / Math.sqrt(
        (months * sum(p => p.x ** 2) - x ** 2) * (months * sum(p => p.y ** 2) - y ** 2),
      );
      assert.equal(row.start, sample[0].date);
      assert.equal(row.date, sample.at(-1).date);
      assert.equal(row.n, months);
      assert.ok(Math.abs(row.r - expected) < 1e-12);
    });
  }
  for (const months of [0, 11, 12.5, 13, 61, NaN, "12"])
    assert.throws(() => rollingPearson(pairs, monthlyDate(0), monthlyDate(64), months));
});
test("Uma lacuna invalida somente as janelas que incluem o mês ausente", () => {
  const pairs = Array.from({ length: 25 }, (_, i) => ({
    date: monthlyDate(i), x: i, y: i < 12 ? i : -i,
  }));
  for (const missing of [[], [{ ...pairs[12], x: NaN }], [{ ...pairs[12], y: null }]]) {
    const input = [...pairs.slice(0, 12), ...missing, ...pairs.slice(13)];
    const rows = rollingPearson(input, "2020-01-01", "2022-01-01", 12);
    assert.equal(rows.length, 14);
    assert.deepEqual(rows[0], { start: "2020-01-01", date: "2020-12-01", n: 12, r: 1 });
    assert.ok(rows.slice(1, -1).every(row => row.n === 11 && row.r === null));
    assert.deepEqual(rows.at(-1), { start: "2021-02-01", date: "2022-01-01", n: 12, r: -1 });
  }
  assert.deepEqual(rollingPearson([], "2020-01-01", "2020-12-01", 12),
    [{ start: "2020-01-01", date: "2020-12-01", n: 0, r: null }]);
});
test("Janela usa o calendário de Y e pode incluir X anterior ao filtro", () => {
  const x = Array.from({ length: 14 }, (_, i) => ({ date: monthlyDate(i), value: i }));
  const y = x.map((p, i) => ({ date: monthlyDate(i + 6), value: 2 * p.value }));
  const pairs = lagPairs(x, y, 6, "2020-07-01", "2021-08-01");
  assert.deepEqual(rollingPearson(pairs, "2020-07-02", "2021-07-31", 12),
    [{ start: "2020-08-01", date: "2021-07-01", n: 12, r: 1 }]);
  assert.deepEqual(rollingPearson(pairs, "2020-07-02", "2021-06-30", 12), []);
});
test("Série decimal constante preserva a contagem e deixa a correlação ausente", () => {
  for (const axis of ["x", "y"]) {
    const pairs = Array.from({ length: 12 }, (_, i) => ({
      date: monthlyDate(i), x: i, y: i, [axis]: 0.1,
    }));
    assert.equal(pearson(pairs), null);
    assert.deepEqual(rollingPearson(pairs, pairs[0].date, pairs.at(-1).date, 12),
      [{ start: "2020-01-01", date: "2020-12-01", n: 12, r: null }]);
  }
});
test("Degraus iguais com sujeira de ponto flutuante contam como série constante", () => {
  const pairs = Array.from({ length: 24 }, (_, i) => ({ date: monthlyDate(i), x: (3 + (i + 1) / 10) - (3 + i / 10), y: Math.sin(i) }));
  assert.ok(new Set(pairs.map(p => p.x)).size > 1);
  assert.equal(pearson(pairs), null);
  assert.equal(uncertainty(pairs), null);
  assert.equal(pearson(pairs.map((p, i) => ({ ...p, x: 1e6 + i / 100 }))) === null, false);
});
test("Faixa de incerteza confere com o cálculo feito em NumPy", () => {
  const pairs = Array.from({ length: 120 }, (_, t) => ({ date: monthlyDate(t), x: Math.sin(t / 5) + Math.cos(t * 1.7), y: Math.sin(t / 5 + 0.4) + Math.sin(t * 2.9) }));
  const result = uncertainty(pairs);
  for (const [value, expected] of [[pearson(pairs), 0.4726300847725466], [result.effective, 19.400078668100832], [result.low, 0.029465532705832014], [result.high, 0.7605122695161559]])
    assert.ok(Math.abs(value - expected) < 1e-9, value + " " + expected);
  assert.deepEqual(result.slow, [false, false]);
  // Um mês faltando impede medir a semelhança entre meses vizinhos.
  assert.equal(uncertainty(pairs.toSpliced(50, 1)), null);
  assert.equal(uncertainty(pairs.slice(0, 35)).low, null);
});
test("Séries com tendência ficam sem faixa e com aviso", () => {
  const pairs = Array.from({ length: 100 }, (_, t) => ({ date: monthlyDate(t), x: t + Math.sin(t), y: 2 * t + Math.cos(t * 3) }));
  const result = uncertainty(pairs);
  assert.deepEqual(result.slow, [true, true]);
  assert.equal(result.low, null);
  assert.ok(result.effective < 12);
});
test("Decimais exatos, adições, revisões anuladas e continuidade", () => {
  assert.equal(subtract("9007199254740993.001", "9007199254740993"), "0.001");
  assert.equal(subtract("0.1", "0.3"), "-0.2");
  const meta = {
    baseline_snapshot_id: "a",
    comparisons: [{ snapshot_id: "b" }, { snapshot_id: "c" }],
  };
  const base = {
    code: "1",
    name: "Teste",
    reference_date: "2020-01-01",
    unit: "%",
    difference_unit: "p.p.",
  };
  const events = [
    { ...base, snapshot_id: "b", old_value: "1", new_value: "2" },
    { ...base, snapshot_id: "c", old_value: "2", new_value: "1" },
  ];
  assert.deepEqual(compareCollections(events, meta, "a", "c"), []);
  events[0].old_value = "";
  assert.equal(
    compareCollections(events, meta, "a", "c")[0].event_type,
    "added_observation",
  );
  events[1].old_value = "3";
  assert.throws(() => compareCollections(events, meta, "a", "c"));
  assert.throws(() => compareCollections([], meta, "c", "a"));
});
test("Monitoramento diferencia falha, execução ausente e estado desconhecido", () => {
  const now = Date.parse("2026-11-03T12:00:00Z"),
    manifest = { created_at: "2026-11-03T00:00:00Z" };
  assert.equal(health({ status: "failed" }, manifest, now)[0], "failed");
  assert.equal(health(null, manifest, now)[0], "unknown");
  const success = { status: "success", last_success_at: new Date(now).toISOString() };
  for (const [hours, expected] of [[35.9, "ok"], [36, "ok"], [36.1, "stale"]])
    assert.equal(health(success, manifest, now + hours * 3600000)[0], expected);
  assert.equal(health({ status: "running" }, manifest, now)[0], "running");
});
test("CSV preserva decimais e protege fórmulas", () => {
  const result = csv([
    { value: '=HYPERLINK("x")', negative: -1.2, zero: 0, empty: null },
  ]);
  assert.match(result, /'=HYPERLINK/);
  assert.match(result, /"-1.2","0",""/);
});

test("ExcelJS gera um UUID v4 para a formatação condicional estendida", async () => {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Teste");
  sheet.addRows([[1], [2], [3]]);
  const rule = {
    type: "iconSet",
    iconSet: "3Stars",
    cfvo: [0, 33, 67].map(value => ({ type: "percent", value })),
  };
  sheet.addConditionalFormatting({ ref: "A1:A3", rules: [rule] });
  await book.xlsx.writeBuffer();
  assert.match(rule.x14Id, /^\{[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}\}$/i);
});

test("Excel mantém zero, ausência e texto sem fórmulas executáveis", async () => {
  const { excelFile } = await import("../src/excel.js"),
    { default: ExcelJS } = await import("exceljs");
  const spec = { ...data.catalog[0], name: "=1+1" },
    rows = [
      { code: spec.code, date: "2020-01-01", original: 0 },
      { code: spec.code, date: "2020-02-01", original: null },
    ];
  const buffer = await excelFile(data, rows, spec, "original", [
    "2020-01-01",
    "2020-02-01",
  ]);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer);
  assert.equal(book.getWorksheet("Dados").getCell("D2").value, 0);
  assert.equal(book.getWorksheet("Dados").getCell("D3").value, null);
  assert.equal(book.getWorksheet("Dados").getCell("C2").value, "=1+1");
  for (const sheet of book.worksheets)
    sheet.eachRow((row) =>
      row.eachCell((cell) => assert.equal(cell.formula, undefined)),
    );
});

test("Comparação base 100 usa mês comum e equivale ao Python", async () => {
  const { compareBase100 } = await import("../src/model.js");
  const expected = JSON.parse(
    await readFile(
      new URL("../generated/base100-parity.json", import.meta.url),
    ),
  );
  const actual = compareBase100(
    periodRows(data.rows, "2018-01-01", "2025-06-01"),
    [20539, 20631, 20714],
  );
  assert.equal(actual.base, expected.base);
  assert.equal(actual.rows.length, expected.rows.length);
  actual.rows.forEach((r, i) => {
    const e = expected.rows[i];
    assert.equal(r.date, e.date);
    assert.equal(r.code, e.code);
    if (e.base100 === null) assert.equal(r.base100, null);
    else assert.ok(Math.abs(r.base100 - e.base100) < 1e-10);
  });
  const rows = [
    { code: 1, date: "2020-01-01", original: 10 },
    { code: 1, date: "2020-02-01", original: 20 },
    { code: 2, date: "2020-02-01", original: 4 },
    { code: 1, date: "2020-03-01", original: null },
    { code: 2, date: "2020-03-01", original: 8 },
  ];
  assert.deepEqual(
    compareBase100(rows, [1, 2]).rows.map((r) => r.base100),
    [100, 100, null, 200],
  );
  assert.equal(compareBase100(rows, [1, 9]).base, null);
  assert.equal(compareBase100(rows, []).base, null);
  rows[2].original = 0;
  assert.equal(compareBase100(rows, [1, 2]).base, null);
});

test("Links preservam filtros, listas vazias, Unicode e defasagem zero", async () => {
  const { readShare, shareHash, pageKeys } = await import("../src/share.js");
  const examples = {
    overview: { "panorama-code": "29034" },
    fiscal: {
      "fiscal-view": "tesouro", "treasury-period": "rolling",
      "treasury-chart": "primary", "treasury-reference": "2026-02-01",
      treasurystart: "2025-10-01", treasuryend: "2026-04-01",
    },
    inflation: { "inflation-codes": ["433","7456"], "inflation-groups": ["1635"], "inflation-metric": "inflation_ytd", "inflation-group-month": "2025-02-01", inflationstart: "2025-01-01", inflationend: "2025-12-01" },
    credit: { segment: "PF", "credit-PF": ["20540", "20716"], "credit-view": "combined", creditstart: "2020-01-01" },
    comparison: { "comparison-codes": [], comparisonstart: "2020-01-01", comparisonend: "2021-02-01" },
    explorer: { "explorer-code": "20539", "explorer-metric": "base100" },
    relations: { lag: 0, "relation-x": "432", "relation-y": "21084" },
    revisions: { "revision-types": ["revision"], "compare-initial": "abc123" },
    dictionary: { "dictionary-search": "Inflação & crédito + juros? #Brasil", "dictionary-code": "433" },
  };
  for (const page of Object.keys(pageKeys)) {
    const state = examples[page] || {};
    assert.deepEqual(readShare(shareHash(page, state)), { page, state });
  }
  assert.deepEqual(readShare("#explorer"), { page: "explorer", state: {} });
});
test("Visão geral é a única entrada e recupera filtros válidos de links antigos do Panorama", async () => {
  const { readShare, shareHash, pageKeys } = await import("../src/share.js");
  assert.equal(Object.hasOwn(pageKeys, "panorama"), false);
  const home = { page: "overview", state: {} };
  for (const hash of ["", "#overview", "#panorama", "#panorama?v=1&panorama-code=888888",
    "#overview?v=1&panorama-code=433%3Cscript%3E", "#constructor?v=1&panorama-code=432"])
    assert.deepEqual(readShare(hash), home);
  const state = { "panorama-code": "22109" };
  assert.deepEqual(readShare("#panorama?v=1&panorama-code=22109&explorer-code=432"), { page: "overview", state });
  assert.equal(shareHash("panorama", state), "#overview?v=1&panorama-code=22109");
  assert.equal(shareHash("overview", { "panorama-code": "433" }), "#overview");
  assert.equal(shareHash("overview", { "panorama-code": "unknown" }), "#overview");
});
test("Links inválidos ignoram chaves desconhecidas, tipos incorretos e datas impossíveis", async () => {
  const { readShare } = await import("../src/share.js");
  assert.deepEqual(readShare('#comparison?v=1&comparison-codes=%7B%7D&comparisonstart=2020-02-31&__proto__=x').state, {});
  assert.deepEqual(readShare('#relations?v=1&lag=99').state, {});
  assert.deepEqual(readShare('#relations?v=1&lag=%22hello%22').state, {});
  assert.deepEqual(readShare('#explorer?v=2&explorer-code=433').state, {});
  assert.equal(readShare('#constructor?v=1').page, 'overview');
  assert.equal(readShare('#not-a-page').page, 'overview');
});

test("Composição usa total do segmento no mesmo mês e preserva ausência e zero", async () => {
  const {compositionRows} = await import("../src/model.js");
  const specs = [{code:1,credit_composition:true,segment:"PF",modality:"A"},{code:2,credit_composition:true,segment:"PF",modality:"B"}];
  const rows=[{code:20541,date:"2025-01-01",original:100},{code:1,date:"2025-01-01",original:25},{code:20541,date:"2025-02-01",original:200},{code:2,date:"2025-02-01",original:0}];
  assert.deepEqual(compositionRows(rows,specs,"PF").map(r=>r.share),[25,null,null,0]);
  for (const total of [0,null,-1,20]) assert.equal(compositionRows([{code:20541,date:"2025-01-01",original:total},rows[1]],specs,"PF")[0].share,null);
  assert.throws(()=>compositionRows([...rows,rows[0]],specs,"PF"),/duplicadas/);
  assert.deepEqual(compositionRows(rows,specs,"PJ"),[]);
});

test("Tesouro reinicia o acumulado em janeiro e calcula 12 meses antes do recorte", () => {
  const rows = Array.from({ length: 13 }, (_, i) => ({
    date: new Date(Date.UTC(2025, i, 1)).toISOString().slice(0, 10),
    primary: i - 1,
  }));
  const year = treasurySeries(rows, "year");
  assert.equal(year[11].primary, 54);
  assert.equal(year[12].start, "2026-01-01");
  assert.equal(year[12].primary, 11);
  const rolling = treasurySeries(rows, "rolling");
  assert.equal(rolling[10].primary, null);
  assert.equal(rolling[11].primary, 54);
  const [january] = periodRows(rolling, "2026-01-01", "2026-01-01");
  assert.equal(january.start, "2025-02-01");
  assert.equal(january.primary, 66);
  const gap = rows.filter(r => r.date !== "2025-06-01");
  assert.equal(treasurySeries(gap, "rolling").at(-1).primary, null);
  assert.equal(treasurySeries(gap, "year").at(-2).primary, null);
  assert.equal(treasurySeries(gap, "year").at(-1).primary, 11);
  assert.throws(() => treasurySeries([...rows, rows[0]], "month"), /duplicado/);
  assert.throws(() => treasurySeries(rows, "invalid"), /inválido/);
});

test("Tesouro exporta as 13 rubricas em milhões, seus sinais, janela e origem", () => {
  const row = {
    date: "2025-01-01", gross: 20, tax: 16, incentives: -1.25, pensions: 5.25,
    other_revenue: 0, transfers: 3, net: 17, expense: 19, benefits: 10,
    payroll: 5, mandatory: 1, programmed: 3, primary: -2,
  };
  const meta = {
    source_url: "https://www.tesourotransparente.gov.br/ckan/dataset/resultado-do-tesouro-nacional",
    file_url: "https://www.tesourotransparente.gov.br/arquivo.xlsx",
    source_updated_at: "2025-02-24T11:00:00", collected_at: "2025-02-25T15:00:00Z",
    sha256: "a".repeat(64),
  };
  const [monthly] = treasuryExport(treasurySeries([row], "month"), "month", meta);
  for (const [key, value] of Object.entries({ ...row, ...meta })) assert.equal(monthly[key], value, key);
  assert.equal(monthly.unit, "R$ milhões correntes");
  assert.equal(monthly.scope, "Governo Central");
  assert.match(monthly.sign_convention, /positivo indica superávit/);
  assert.match(monthly.source, /Tesouro Nacional/);
  const [partial] = treasuryExport(treasurySeries([row], "rolling"), "rolling", meta);
  assert.equal(partial.primary, null);
  assert.equal(partial.window_start, "2024-02-01");
  assert.equal(partial.reference_basis, "Últimos 12 meses");
});

test("Trabalho e renda preserva trimestre móvel, ausências e unidades", async () => {
  const { laborPeriod, laborExport } = await import("../src/labor.js");
  assert.equal(laborPeriod("2026-01-01"), "11/2025–01/2026");
  const specs = [{code:24369, name:"Desocupação", unit:"%", measure_type:"rate"}, {code:24382,name:"Rendimento",unit:"R$",measure_type:"income_real"}];
  const rows = laborExport([{code:24369,date:"2026-01-01",original:0,diff12_pp:-2},{code:24382,date:"2026-01-01",original:null,yoy_pct:null}], specs, {snapshot_id:"test"}, "2026-08");
  assert.equal(rows[0].value,0);
  assert.equal(rows[0].change_unit,"p.p.");
  assert.equal(rows[0].change12,-2);
  assert.equal(rows[1].value,null);
  assert.equal(rows[1].income_price_base,"2026-08");
  assert.equal(rows[1].change_unit,"%");
  const { shareHash, readShare } = await import("../src/share.js");
  const state = {"labor-code":"24382","labor-metric":"yoy_pct","labor-reference":"2026-01-01",laborstart:"2025-01-01",laborend:"2026-01-01"};
  assert.deepEqual(readShare(shareHash("labor",state)),{page:"labor",state});
});

test("CSV em português preserva precisão, separadores e protege texto", () => {
  const rows = [{code:"00123", name:'Ação; "teste",\nlinha', original:-1234.567891234, zero:0, missing:null, text:"  =1+1"}];
  const localized = csv(rows, undefined, "excel");
  assert.ok(localized.startsWith('\ufeff"Código SGS";"Indicador";"Valor original"'));
  assert.ok(localized.includes('"00123";"Ação; ""teste"",\nlinha";"-1234,567891234";"0";""'));
  assert.ok(localized.includes("'  =1+1"));
  const analysis = csv(rows, undefined, "analysis");
  assert.ok(analysis.includes('"original"'));
  assert.ok(analysis.includes('"-1234.567891234"'));
  assert.throws(() => csv([{value:Infinity}]), /não finito/);
  assert.throws(() => csv(rows, undefined, "invalid"), /Perfil/);
});

test("Concessões comparam meses exatos, preservam zeros e mantêm ajustes independentes", () => {
  const rows = concessionRows([
    {date:"2025-03-01",daily_average:80},
    {date:"2026-02-01",business_days:18,original:1800,daily_average:100},
    {date:"2026-03-01",business_days:22,original:2200,daily_average:100},
    {date:"2026-04-01",daily_average:0},
    {date:"2026-05-01",daily_average:20},
  ], [{date:"2026-03-01",original:2180,mom_pct:-1}, {date:"2026-06-01",original:123}]);
  assert.equal(rows[1].daily_mom_pct, null);
  assert.equal(rows[1].adjusted, null);
  assert.equal(rows[2].daily_mom_pct, 0);
  assert.equal(rows[2].daily_yoy_pct, 25);
  assert.equal(rows[2].adjusted, 2180);
  assert.equal(rows[2].adjusted_mom_pct, -1);
  assert.equal(rows[3].daily_mom_pct, -100);
  assert.equal(rows[4].daily_mom_pct, null);
  assert.equal(rows[5].original, null);
  assert.equal(rows[5].adjusted, 123);
  const [one] = concessionExport(rows.slice(2,3), {segment:"PJ",code:20632,unit:"R$ milhões"},
    {code:24440}, {snapshot_id:"a",as_of:"2026-12-15"});
  assert.equal(one.daily_unit, "R$ milhões por dia útil");
  assert.equal(one.adjusted_code, 24440);
  assert.equal(one.business_days, 22);
  assert.equal(one.daily_average, 100);
  assert.equal(one.snapshot_id, "a");
});

test("Composição exportável preserva dados, unidades e lacunas", async () => {
  const {exportFigure} = await import("../src/chart-export.js");
  const traces=[{name:"Série A",type:"scatter",mode:"lines",x:["2026-01-01","2026-02-01","2026-03-01"],y:[0,null,-1.25],yaxis:"y2",line:{color:"#285c50"}}];
  const original=structuredClone(traces);
  const meta={title:"Teste",source:"Fonte: BCB/SGS 432",period:"01/2026–03/2026",asOf:"2026-11-09"};
  const result=exportFigure(traces,{xaxis:{},yaxis:{title:{text:"R$ milhões"}},yaxis2:{title:{text:"%"},overlaying:"y",side:"right"}},meta,{title:"Teste <script>",subtitle:"Ação & crédito",labels:"last",colors:["#abcdef"]});
  assert.deepEqual(traces,original);assert.deepEqual(result.data[0].y,[0,null,-1.25]);assert.equal(result.data[0].yaxis,"y2");
  assert.equal(result.layout.yaxis2.title.text,"%");assert.equal(result.data[0].connectgaps,false);
  assert.deepEqual(result.data[0].text,["","","-1,25"]);assert.match(result.layout.title.text,/&lt;script&gt;/);
  assert.match(result.layout.annotations[0].text,/Fonte: BCB.*Coleta: 09\/11\/2026/);assert.equal(result.layout.annotations[1].text,"Ação &amp; crédito");
  // Sem margens fixas: o espaço à direita e no topo depende só do conteúdo.
  assert.ok(result.layout.margin.r<60 && result.layout.margin.t<170);
  const legend=(names,title)=>exportFigure(names.map(name=>({...traces[0],name})),{xaxis:{},yaxis:{}},{...meta,title}).layout;
  assert.equal(legend(["Selic"],"Selic · meta").showlegend,false);
  assert.equal(legend(["Selic"],"Comparação").showlegend,true);
  assert.equal(legend(["Selic","IPCA"],"Selic e IPCA").showlegend,true);
  assert.ok(legend(Array(8).fill("Nome longo de uma série de crédito"),"A").margin.t>legend(["a","b"],"A").margin.t+20);
  const single = exportFigure([{...traces[0],y:[null,0,null]}],{xaxis:{},yaxis:{}},meta);
  assert.equal(single.data[0].mode,"markers");
  assert.equal(result.data[0].mode,"lines+text");
  const many=[{...traces[0],x:Array.from({length:70},(_,i)=>i),y:Array.from({length:70},(_,i)=>i)}];
  const bars=exportFigure(many,{xaxis:{},yaxis:{}},meta,{labels:"all",kind:"bar"});
  assert.equal(bars.data[0].type,"bar");assert.equal(bars.data[0].constraintext,"none");assert.ok(bars.notice);assert.equal(bars.data[0].text.filter(Boolean).length,1);
});

import { overviewRows, panoramaRows, referenceLabel } from '../src/panorama.js';
test('Panorama preserva referências distintas, ausências, zeros e déficits', () => {
  const result = panoramaRows([
    {code:433,date:'2026-08-01',original:0.2,inflation12:4.5},
    {code:433,date:'2026-09-01',original:0.1,inflation12:null},
    {code:432,date:'2026-09-01',original:0},
    {code:22707,date:'2026-08-01',original:-123},
  ],[]);
  assert.equal(result.length,6);
  assert.equal(result.find(r=>r.code===433).date,'2026-09-01');
  assert.equal(result.find(r=>r.code===433).value,null);
  assert.equal(result.find(r=>r.code===432).value,0);
  assert.equal(result.find(r=>r.code===22707).value,-123);
  assert.equal(result.find(r=>r.code===22109).date,null);
  assert.equal(referenceLabel('2026-04-01','quarter'),'2º trimestre de 2026');
  assert.equal(referenceLabel('2026-01-01','rolling'),'Trimestre móvel: 11/2025–01/2026');
});

test("Visão geral reúne nove indicadores sem repetir a Selic e preserva as variações das famílias", () => {
  const rows = overviewRows([
    { code: 432, date: "2026-11-01", original: 13.75, diff_pp: 0 },
    { code: 22109, date: "2026-07-01", original: 105.3, qoq_pct: 0.8 },
    { code: 21084, date: "2026-10-01", original: 4.1, diff_pp: 0.14 },
    { code: 29037, date: "2026-09-01", original: 48.5, diff_pp: -0.05 },
    { code: 29034, date: "2026-09-01", original: 28, diff_pp: null },
    { code: 433, date: "2026-11-01", original: 0.3, inflation12: null, diff_pp: 0.1 },
  ], []);
  const cards = new Map(rows.map(row => [row.code, row]));
  assert.equal(rows.length, 9);
  assert.equal(cards.size, 9);
  assert.equal(cards.get(432).cardValue, "13,75% a.a.");
  assert.equal(cards.get(432).change, "Estável");
  assert.equal(cards.get(22109).end, "2026-09-01");
  assert.equal(cards.get(22109).gap, "2 meses antes");
  assert.equal(cards.get(21084).trend.tone, "adverse");
  assert.equal(cards.get(21084).gap, "1 mês antes");
  assert.equal(cards.get(29037).trend.tone, "favorable");
  assert.equal(cards.get(29037).trend.value, -0.05);
  assert.equal(cards.get(29037).gap, "2 meses antes");
  assert.equal(cards.get(29034).cardValue, "28,00%");
  assert.equal(cards.get(29034).trend, null);
  assert.equal(cards.get(433).cardValue, "Indisponível");
  assert.equal(cards.get(433).trend, null);
});

test("Cartões comparam só com a referência exata e omitem o texto nas lacunas", () => {
  const rows = [
    { code: 433, date: "2026-10-01", original: 0.2, inflation12: 4.628 },
    { code: 433, date: "2026-11-01", original: 0.3, inflation12: 4.816 },
    { code: 3698, date: "2026-10-01", original: 5 }, { code: 3698, date: "2026-11-01", original: 5.52 },
    { code: 24369, date: "2025-10-01", original: 5.4 }, { code: 24369, date: "2026-10-01", original: 5.1 },
    { code: 22707, date: "2025-11-01", original: 5040 }, { code: 22707, date: "2026-11-01", original: 6877.5 },
    { code: 22109, date: "2026-04-01", original: 100, qoq_pct: 0.338 },
    { code: 22109, date: "2026-07-01", original: 99.6, qoq_pct: -0.387 },
  ];
  const texts = input => Object.fromEntries(overviewRows(input, []).map(r => [r.code, r.comparison]));
  const all = texts(rows);
  assert.equal(all[433], "ante 4,63% em 10/2026");
  assert.equal(all[3698], "+10,4% no mês");
  assert.equal(all[24369], "−0,3 p.p. em um ano");
  assert.equal(all[22707], "ante US$ 5,04 bi em 11/2025");
  assert.equal(all[22109], "ante 0,34% no trimestre anterior");
  assert.equal(all[432], "");
  assert.equal(all[21084], "");
  // Recuar a primeira leitura em um mês desfaz a sequência em todas as séries.
  const first = rows.filter((r, i) => i % 2 === 0).map(r => ({ ...r, date: r.date.replace(/-(..)-/, (_, m) => "-" + String(m - 1).padStart(2, "0") + "-") }));
  const gaps = texts([...first, ...rows.filter((r, i) => i % 2)]);
  for (const code of [433, 3698, 24369, 22707, 22109]) assert.equal(gaps[code], "", String(code));
});
test("Leitura na tela abrevia moedas e pessoas, usa o sinal de menos e não altera arquivos", () => {
  for (const [value, unit, text] of [
    [4718000, "R$ milhões", "R$ 4,72 tri"], [35204, "US$ milhões", "US$ 35,2 bi"], [-4375.2, "US$ milhões", "US$ −4,38 bi"],
    [0, "R$ milhões", "R$ 0,00 mi"], [103700, "mil pessoas", "103,7 milhões de pessoas"], [567, "mil pessoas", "567 mil pessoas"],
    [1200, "mil pessoas", "1,20 milhão de pessoas"], [5.6645, "R$/US$", "R$ 5,6645"], [3698, "R$", "R$ 3.698"],
    [31234, "R$ milhões por dia útil", "R$ 31,2 bi por dia útil"], [31234, "R$ milhões de 2026-11", "R$ 31,2 bi"],
    [999960, "R$ milhões", "R$ 1,00 tri"], [999.97, "US$ milhões", "US$ 1,00 bi"], [999.6, "mil pessoas", "1,00 milhão de pessoas"],
    [1996, "mil pessoas", "2,00 milhões de pessoas"], [253.15, "R$ bilhões", "R$ 253,2 bi"],
    [-0.387, "%", "−0,39%"], [-0.001, "%", "0,00%"], [null, "R$ milhões", "—"],
  ]) assert.equal(readable(value, unit), text);
  assert.equal(decimalText("-3965.7"), "−3.965,7");
  assert.equal(decimalText(""), "—");
  assert.deepEqual(axisScale("R$ milhões", 7.4e6), { divisor: 1e6, unit: "R$ trilhões" });
  assert.deepEqual(axisScale("R$ milhões de 2026-11", 8e5), { divisor: 1e3, unit: "R$ bilhões de 11/2026" });
  assert.deepEqual(axisScale("mil pessoas", 103700), { divisor: 1e3, unit: "milhões de pessoas" });
  assert.deepEqual(axisScale("% a.a.", 14), { divisor: 1, unit: "% a.a." });
  assert.match(csv([{ value: -4375.2 }], undefined, "excel"), /"-4375,2"/);
  assert.match(csv([{ value: -4375.2 }], undefined, "analysis"), /"-4375.2"/);
});
test("O saldo comercial abreviado mantém o sinal e o valor original em milhões de dólares", () => {
  for (const [original, label] of [
    [null, "Indisponível"], [0, "US$ 0,00 mi"], [-1.5, "US$ −1,50 mi"],
    [1000, "US$ 1,00 bi"], [-2356, "US$ −2,36 bi"],
  ]) {
    const rows = overviewRows([{ code: 22707, date: "2026-11-01", original }], []);
    const balance = rows.find(row => row.code === 22707);
    assert.equal(balance.cardValue, label);
    assert.equal(balance.value, original);
    assert.equal(balance.unit, "US$ milhões");
  }
});

test('Detalhamento IBGE preserva zeros, negativos, ausências e códigos separados', async () => {
  const {detailRows} = await import('../src/inflation-detail.js');
  const rows = detailRows({name:'IPCA',table:'7060',source_url:'https://sidra.ibge.gov.br/tabela/7060',created_at:'2026-11-10T00:00:00Z',categories:{'7173':{name:'1101002.Arroz',level:4}},locations:{'1':{name:'Brasil'}},rows:[['2026-09-01','1','7173',0,-0.5,null,0.8]]});
  assert.equal(rows[0].monthly,0);
  assert.equal(rows[0].ytd,-0.5);
  assert.equal(rows[0].annual,null);
  assert.equal(rows[0].category,'7173');
  assert.equal(rows[0].source,'IBGE/SIDRA');
  assert.equal(rows[0].code,undefined);
});

const selicRow = focus => overviewRows(data.rows, data.catalog, focus).find(r => r.code === 432);
test("A meta Selic do cartão confere com o cálculo Python", () => {
  const expected = parity.overview_selic, row = selicRow(data.focus);
  assert.equal(row.value, expected.value);
  assert.equal(row.asOf ?? row.date, expected.reference);
  assert.equal(!!row.asOf, expected.current);
});
test("A meta Selic usa a pesquisa Focus só quando é posterior ao mês da série", () => {
  const rows = [{ code: 432, date: "2026-11-01", original: 15, diff_pp: -0.25 },
    { code: 433, date: "2026-12-01", original: 0.3, inflation12: 4.5 }];
  const row = (survey_date, initial_target = 14.5) => overviewRows(rows, [], survey_date && { rows: [{ survey_date, initial_target }] })
    .find(r => r.code === 432);
  const current = row("2026-12-01");
  assert.equal(current.value, 14.5);
  assert.equal(current.cardValue, "14,50% a.a.");
  assert.equal(current.cardPeriod, "Vigente em 01/12/2026");
  assert.equal(current.period, current.cardPeriod);
  assert.equal(current.trend, null);
  assert.equal(current.change, "");
  assert.match(current.description, /última pesquisa Focus/);
  // A defasagem continua baseada na série mensal.
  assert.equal(current.end, "2026-11-01");
  assert.equal(current.gap, "1 mês antes");
  for (const old of [row(undefined), row("2026-11-30"), row("2026-10-31"), row("2026-12-18", null)]) {
    assert.equal(old.value, 15);
    assert.equal(old.cardPeriod, "11/2026");
    assert.equal(old.change, "0,25 p.p.");
    assert.equal(old.asOf, undefined);
  }
});

test("Atalhos de período contam meses inteiros e só aparecem quando o histórico cobre a janela", () => {
  const dates = Array.from({ length: 61 }, (_, i) => monthDate(monthNumber("2021-11-01") + i));
  const presets = periodPresets(dates);
  assert.deepEqual(presets.map(p => [p.label, p.start, p.end]), [
    ["1 ano", "2025-12-01", "2026-11-01"],
    ["5 anos", "2021-12-01", "2026-11-01"],
    ["Tudo", "2021-11-01", "2026-11-01"],
  ]);
  assert.equal(periodRows(dates.map(date => ({ date })), presets[0].start, presets[0].end).length, 12);
  // Trimestres: quatro referências por ano. Ordem e repetições na entrada não importam.
  const quarters = ["2026-07-01", "2025-07-01", "2025-10-01", "2026-01-01", "2026-04-01", "2026-04-01"];
  assert.deepEqual(periodPresets(quarters)[0], { key: "1", label: "1 ano", start: "2025-10-01", end: "2026-07-01" });
  // Uma lacuna no começo da janela avança para o próximo mês com dado.
  assert.equal(periodPresets(dates.filter(d => d !== "2025-12-01"))[0].start, "2026-01-01");
  assert.deepEqual(periodPresets(["2026-11-01"]).map(p => p.key), ["all"]);
  assert.deepEqual(periodPresets([]), []);
});
