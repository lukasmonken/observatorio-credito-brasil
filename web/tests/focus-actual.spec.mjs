import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const read = path => JSON.parse(readFileSync(new URL("../generated/" + path, import.meta.url)));
const data = read(read("site.json").data);
const route = "#credit?v=1&credit-view=focus-actual";
const month = d => d.slice(5, 7) + "/" + d.slice(0, 4);
const day = d => d.split("-").reverse().join("/");
const fmt = v => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

test("Focus × realizado abre no último IPCA anual completo e identifica a pesquisa anterior", async ({ page }) => {
  const actuals = new Map(data.rows.filter(r => r.code === 433).map(r => [r.date, r.inflation12]));
  const dateOf = r => r.window_end.slice(0, 7) + "-01";
  const survey = data.focus.rows.findLast(r => Number.isFinite(actuals.get(dateOf(r))));
  const actual = actuals.get(dateOf(survey));
  await page.goto("#credit");
  await page.locator(".panel-views").getByRole("link", { name: "Focus × realizado" }).click();
  await expect(page.locator("#actual-indicator")).toHaveValue("ipca");
  await expect(page.locator("#actual-horizon")).toHaveValue("12");
  await expect(page.locator("#actualend")).toHaveValue(dateOf(survey));
  await expect(page.locator(".summary-range")).toContainText(day(survey.survey_date));
  await expect(page.locator(".summary-range")).toContainText(month(survey.window_start) + " a " + month(survey.window_end));
  await expect(page.locator(".actual-cards .value").nth(0)).toHaveText(fmt(survey.ipca) + "%");
  await expect(page.locator(".actual-cards .value").nth(1)).toHaveText(fmt(actual) + "%");
  await expect(page.locator(".focus-chart .chart-export")).toBeVisible();
  const trace = await page.locator(".focus-chart .js-plotly-plot").evaluate(n => n.data.map(t => t.y.at(-1)));
  expect(trace[0]).toBeCloseTo(survey.ipca, 9);
  expect(trace[1]).toBeCloseTo(actual, 9);
});

test("Selic compara o fechamento, conserva os filtros e baixa a janela no CSV", async ({ page }) => {
  const end = "2024-03-01", survey = data.focus.rows.find(r => r.date === "2023-12-01");
  const forecast = survey.closing_targets[2][0];
  const actual = data.rows.find(r => r.code === 432 && r.date === end).original;
  await page.goto(route);
  const values = { "actual-indicator": "selic", "actual-horizon": "3", actualstart: end, actualend: end };
  for (const [id, value] of Object.entries(values)) await page.locator("#" + id).selectOption(value);
  await expect(page.locator("#share-url")).toHaveValue(/actual-horizon=3/);
  await page.reload();
  for (const [id, value] of Object.entries(values)) await expect(page.locator("#" + id)).toHaveValue(value);
  await expect(page.locator(".actual-cards .value").nth(0)).toHaveText(fmt(forecast) + "% a.a.");
  await expect(page.locator(".actual-cards .value").nth(1)).toHaveText(fmt(actual) + "% a.a.");
  await expect(page.locator(".focus-chart")).toContainText("Erro absoluto médio de " + fmt(Math.abs(actual - forecast)));
  await page.locator(".focus-chart summary").filter({ hasText: "Ver histórico em tabela" }).click();
  await expect(page.locator(".focus-chart tbody tr")).toHaveCount(1);
  await expect(page.locator(".focus-chart tbody")).toContainText(day(survey.survey_date));
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar comparação · CSV" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("focus-selic-3m.csv");
  const csv = readFileSync(await file.path(), "utf8").trim().split(/\r?\n/);
  expect(csv).toHaveLength(2);
  expect(csv[0]).toContain("Realizado menos projeção (p.p.)");
  for (const value of [survey.survey_date, "2024-01-01", "2024-03-31", end, data.manifest.snapshot_id])
    expect(csv[1]).toContain(value);
  await page.locator("#actualstart").selectOption("2024-04-01");
  await expect(page.locator("main .alert")).toContainText("O primeiro resultado deve ser anterior");
  await expect(page.locator(".actual-cards")).toHaveCount(0);
  await expect(page.locator(".focus-chart")).toHaveCount(0);
});
