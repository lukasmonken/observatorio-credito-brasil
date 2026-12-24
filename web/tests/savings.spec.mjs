import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const url = "#inflation?v=1&inflation-view=savings";
const period = "&savingsstart=2015-01-01&savingsend=2026-12-01";

test("Aplicação de 2015 a 2026 confere com a calculadora oficial", async ({ page }) => {
  await page.goto(url + period);
  const main = page.locator("main"), value = main.locator(".kpi .value");
  await expect(value.nth(1)).toHaveText("R$ 2.078,97");
  // 3.118,40 antes do imposto de 15% sobre o rendimento.
  await expect(value.first()).toHaveText("R$ 2.800,64");
  await expect(main.locator(".js-plotly-plot")).toBeVisible();
  expect(await main.locator(".js-plotly-plot").evaluate(n => n.data.map(t => t.name))).toEqual(["CDB a 100% do CDI", "Poupança", "Inflação (IPCA)"]);
  await page.locator("#savings-share").selectOption("90");
  await expect(main.locator("tbody tr").nth(1)).toContainText("2.783,22");
  await page.locator("#savings-value").fill("2.000,00");
  await expect(value.nth(1)).toHaveText("R$ 4.157,94");
});

test("Regra antiga, erros, CSV e celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("#inflation");
  await page.getByRole("link", { name: "CDI e poupança" }).click();
  const main = page.locator("main"), details = main.locator(".technical-details");
  await expect(main.locator(".kpi")).toHaveCount(3);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar simulação · CSV" }).click();
  expect((await readFile(await (await download).path(), "utf8")).trim().split("\n")).toHaveLength(14);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  for (const [start, text] of [["2012-05-01", "regra antiga"], ["2012-06-01", "regra atual"]]) {
    await page.locator("#savingsstart").selectOption(start);
    await expect(details).toContainText(text);
  }
  await page.locator("#savingsend").selectOption("2012-06-01");
  await expect(main.getByText("Escolha o depósito antes do resgate.")).toBeVisible();
  await page.locator("#savings-value").fill("abc");
  await expect(main.getByText(/Informe um valor em reais/)).toBeVisible();
  await page.getByRole("link", { name: "Calculadora", exact: true }).click();
  await expect(page.locator("#calculator-value")).toBeVisible();
});
