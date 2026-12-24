import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const url = "#inflation?v=1&inflation-view=calculator";

test("Calculadora repete o resultado oficial e compara os índices", async ({ page }) => {
  await page.goto("#inflation");
  await page.getByRole("link", { name: "Calculadora", exact: true }).click();
  const main = page.locator("main"), value = main.locator(".kpi .value");
  await expect(value).toHaveCount(3);
  await page.locator("#calculatorstart").selectOption("2020-01-01");
  await page.locator("#calculatorend").selectOption("2020-12-01");
  // Resultados da Calculadora do Cidadão do Banco Central.
  await expect(value.first()).toHaveText("R$ 1.045,17");
  await expect(value.nth(1)).toHaveText("4,52%");
  await expect(value.nth(2)).toHaveText("4,52%");
  await page.locator("#calculator-index").selectOption("188");
  await expect(value.first()).toHaveText("R$ 1.054,47");
  await page.locator("#calculatorstart").selectOption("1994-07-01");
  await page.locator("#calculatorend").selectOption("2026-11-01");
  await expect(value.first()).toHaveText("R$ 9.223,19");
  await expect(main.locator("table").first().locator("tbody tr").first()).toContainText("9.022,00");
  await page.locator("#calculator-value").fill("2.500,00");
  await expect(value.first()).toHaveText("R$ 23.057,98");
  await expect(page.locator("#calculator-value")).toBeFocused();
});

test("Valor inválido, ordem dos meses, link e CSV", async ({ page }) => {
  await page.goto(url + "&calculator-value=1.500%2C00&calculatorstart=2020-01-01&calculatorend=2020-12-01");
  const main = page.locator("main"), value = main.locator(".kpi .value").first();
  await expect(value).toHaveText("R$ 1.567,76");
  await expect(main.locator(".js-plotly-plot")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar cálculo · CSV" }).click();
  const csv = await readFile(await (await download).path(), "utf8");
  expect(csv.trim().split("\n")).toHaveLength(13);
  await page.locator("#calculator-value").fill("abc");
  await expect(main.getByText(/Informe um valor em reais/)).toBeVisible();
  await page.locator("#calculator-value").fill("10");
  await page.locator("#calculatorend").selectOption("2019-12-01");
  await expect(main.getByText(/mês inicial antes do final/)).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: "Índices de inflação" }).click();
  await expect(page.locator("#inflation-metric")).toBeVisible();
});
