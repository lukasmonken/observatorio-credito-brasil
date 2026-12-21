import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const housing = JSON.parse(readFileSync(new URL("../../data/extensions/housing.json", import.meta.url), "utf8"));
const route = "#activity?v=1&activity-view=housing";
const decimal = v => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const trace = page => page.locator(".housing-chart .js-plotly-plot").evaluate(plot => plot.data[0].y);

test("Imóveis e construção mostra os anúncios de cada cidade e exporta somente a seleção", async ({ page }) => {
  await page.goto("#activity");
  await page.getByRole("link", { name: "Imóveis e construção" }).click();
  const cards = page.locator(".housing-cards .value");
  const latest = housing.prices.sale["Índice FipeZAP"].at(-1);
  await expect(cards).toHaveText(["R$ " + decimal(latest[1]) + "/m²", decimal(latest[2]) + "%", decimal(latest[3]) + "%"]);
  await page.selectOption("#housing-city", "São Paulo");
  await page.selectOption("#housing-segment", "business-rent");
  await page.selectOption("#housing-window", "12");
  const rows = housing.prices["business-rent"]["São Paulo"].slice(-12);
  await expect(page.locator(".housing-chart .chart-export")).toBeVisible();
  expect(await trace(page)).toEqual(rows.map(row => row[1]));
  await page.getByText("Ver histórico em tabela", { exact: true }).click();
  await expect(page.locator("main table tbody tr")).toHaveCount(rows.length);
  const promise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar histórico · CSV" }).click();
  const csv = readFileSync(await (await promise).path(), "utf8");
  expect(csv.trim().split(/\r?\n/)).toHaveLength(13);
  expect(csv).toContain("Aluguel comercial · São Paulo");
  expect(csv).toContain(rows[0][0]);
  expect(csv).not.toContain("Venda residencial");
});

test("SINAPI regional, INCC-M e crédito preservam unidades e fontes", async ({ page }) => {
  await page.goto(route + "&housing-topic=costs&housing-region=Paran%C3%A1&housing-metric=materials");
  const latest = housing.costs["Paraná"].at(-1);
  const cards = page.locator(".housing-cards .value");
  await expect(cards).toHaveText(latest.slice(1, 4).map(value => "R$ " + decimal(value) + "/m²"));
  await expect(page.locator(".housing-chart .chart-export")).toBeVisible();
  expect(await trace(page)).toEqual(housing.costs["Paraná"].slice(-24).map(r => r[2]));
  await page.selectOption("#housing-topic", "incc");
  await expect(page.locator(".housing-chart")).toContainText("FGV IBRE · BCB/SGS 7456");
  await expect(page.locator("#housing-metric")).toHaveValue("monthly");
  await page.getByText("Fontes e metodologia", { exact: true }).click();
  await expect(page.getByText(/INCC-DI.*INCC-10/)).toBeVisible();
  await page.selectOption("#housing-topic", "loans");
  const [, granted, rate] = housing.loans.at(-1);
  await expect(cards.nth(1)).toHaveText("R$ " + decimal(granted / 1000) + " bi");
  await expect(cards.nth(2)).toHaveText(decimal(rate) + "% a.a.");
  await page.selectOption("#housing-metric", "rate");
  await expect(page.locator(".housing-chart .chart-export")).toBeVisible();
  expect((await trace(page)).filter(Number.isFinite).at(-1)).toBe(rate);
});
