import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const readJSON = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const site = readJSON("../generated/site.json");
const { rows } = readJSON("../generated/" + site.data).focus;
const route = "#credit?v=1&credit-view=focus";
const latest = rows.at(-1);
const percent = rate => rate.toLocaleString("pt-BR", {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
}) + "%";

async function checkProjection(page, row) {
  expect(row.prices).toHaveLength(12);
  const inflation = row.prices.reduce((factor, price) => factor * (1 + price / 100), 1);
  const real = 100 * ((1 + row.nominal / 100) / inflation - 1);
  expect(row.ipca).toBeCloseTo(100 * (inflation - 1), 9);
  expect(row.real_rate).toBeCloseTo(real, 9);
  await expect(page.locator(".focus-cards .value")).toHaveText([
    percent(real), percent(row.nominal), percent(row.ipca),
  ]);
}

test("Focus calcula o juro real pela relação de Fisher e mostra as projeções usadas", async ({ page }) => {
  await page.goto("#credit");
  const views = page.locator(".panel-views");
  await views.getByRole("link", { name: "Juro real ex-ante" }).click();
  await expect(page.locator("#focus-reference")).toHaveValue(latest.date);
  await checkProjection(page, latest);
  await expect(page.locator("#focus-chart")).toHaveValue("real");
  await expect(page.locator(".focus-chart .chart-export")).toBeVisible();
  const trace = await page.locator(".focus-chart .js-plotly-plot").evaluate(n => n.data.map(t => t.y.at(-1)));
  expect(trace).toHaveLength(1);
  expect(trace[0]).toBeCloseTo(latest.real_rate, 9);
  await page.locator("summary").filter({ hasText: "Como chegamos ao resultado" }).click();
  const tables = page.locator(".focus-inputs table");
  await expect(tables).toHaveCount(2);
  await expect(tables.first()).toBeVisible();
  await expect(tables.last()).toBeVisible();
  const decisions = tables.locator("tbody tr").filter({ hasText: /R\d+\/\d{4}/ });
  await expect(decisions).toHaveCount(latest.meetings.length);
  for (const [meeting] of latest.meetings) await expect(decisions.filter({ hasText: meeting })).toHaveCount(1);
  const prices = tables.filter({ hasNotText: /R\d+\/\d{4}/ }).locator("tbody tr");
  await expect(prices).toHaveCount(12);
  await views.getByRole("link", { name: "Concessões de crédito" }).click();
  await expect(page.locator("#concessions-reference")).toBeVisible();
  await views.getByRole("link", { name: "Indicadores de crédito" }).click();
  await expect(page.locator("#credit-view")).toBeVisible();
  await expect(page.locator(".focus-cards")).toHaveCount(0);
});

test("Focus conserva o intervalo, a referência e a comparação no link e no CSV", async ({ page }) => {
  const interval = rows.slice(-7, -1);
  const selected = interval.at(-2);
  await page.goto(route);
  const choices = {
    focusstart: interval[0].date,
    focusend: interval.at(-1).date,
    "focus-reference": selected.date,
    "focus-baseline": interval[1].date,
    "focus-chart": "all",
  };
  for (const [id, value] of Object.entries(choices)) await page.locator("#" + id).selectOption(value);
  const shared = await page.locator("#share-url").inputValue();
  expect(shared).toContain("credit-view=focus");
  await page.goto(shared);
  await page.reload();
  for (const [id, value] of Object.entries(choices)) await expect(page.locator("#" + id)).toHaveValue(value);
  await checkProjection(page, selected);
  await expect(page.locator(".focus-chart .chart-export")).toBeVisible();
  const series = await page.locator(".focus-chart .js-plotly-plot").evaluate(n => n.data.map(t => t.y));
  expect(series).toHaveLength(3);
  for (const field of ["real_rate", "ipca", "nominal"]) {
    expect(series).toContainEqual(interval.map(row => row[field]));
  }
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar histórico · CSV" }).click();
  const file = await pending;
  const lines = readFileSync(await file.path(), "utf8").trim().split(/\r?\n/);
  expect(lines).toHaveLength(interval.length + 1);
  for (const row of interval) {
    const line = lines.find(line => line.includes(row.survey_date));
    expect(line).toContain(row.window_start);
    expect(line).toContain(row.window_end);
    for (const rate of [row.real_rate, row.ipca, row.nominal]) {
      expect(line).toContain('"' + String(rate).replace(".", ",") + '"');
    }
  }
});
