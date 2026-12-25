import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const rates = JSON.parse(await readFile(new URL("../../data/extensions/savings.json", import.meta.url), "utf8"));
const fmt = v => "R$ " + new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
const noScroll = page => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
async function csvRows(page) {
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar simulação · CSV" }).click();
  return (await readFile(await (await download).path(), "utf8")).trim().split("\n").length;
}

test("Antecipar parcelas calcula parte, quitação e erros", async ({ page }) => {
  await page.goto("#ifdata");
  await page.getByRole("link", { name: "Antecipar parcelas" }).click();
  const main = page.locator("main"), value = main.locator(".kpi .value");
  const part = Array.from({ length: 6 }, (_, i) => 500 / 1.02 ** (19 + i)).reduce((a, b) => a + b);
  await expect(value).toHaveText([fmt(part), fmt(3000 - part), "18"]);
  await page.locator("#prepay-count").fill("24");
  await expect(value).toHaveText(["R$ 9.456,96", "R$ 2.543,04", "0"]);
  await expect.poll(() => main.locator(".js-plotly-plot").evaluate(n => n.data.map(t => t.y.length))).toEqual([24, 24]);
  await page.locator("#prepay-left").fill("1");
  await expect(main.getByRole("heading", { name: "Quitar 1 parcela de R$ 500,00" })).toBeVisible();
  await page.locator("#prepay-left").fill("0");
  await expect(main.getByText(/números inteiros, de 1 a 480/)).toBeVisible();
  await page.locator("#prepay-rate").fill("0");
  await expect(main.getByText(/Informe os juros do contrato/)).toBeVisible();
  await page.locator("#prepay-payment").fill("abc");
  await expect(main.getByText(/Informe a parcela em reais/)).toBeVisible();
});

test("Antecipar parcelas preserva o link, o CSV e o celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("#ifdata?v=1&ifdata-view=prepay&prepay-payment=350%2C00&prepay-rate=6%2C5&prepay-left=10&prepay-count=10");
  await expect(page.locator("main .kpi .value").first()).toHaveText("R$ 2.516,09");
  expect(await csvRows(page)).toBe(11);
  await noScroll(page);
});

test("Quanto guardar usa a poupança dos últimos 12 meses e desconta o que já existe", async ({ page }) => {
  await page.goto("#inflation");
  await page.getByRole("link", { name: "Quanto guardar por mês" }).click();
  const main = page.locator("main"), value = main.locator(".kpi .value");
  const f = rates.series[196].slice(-12).reduce((p, r) => p * (1 + r / 100), 1) ** (1 / 12);
  const sum = Array.from({ length: 24 }, (_, i) => f ** (i + 1)).reduce((a, b) => a + b);
  await expect(value.nth(1)).toHaveText(fmt(10000 / sum));
  await expect(value.nth(2)).toHaveText("R$ 416,67");
  await page.locator("#goal-initial").fill("1.000,00");
  await expect(value.nth(1)).toHaveText(fmt((10000 - 1000 * f ** 24) / sum));
  await expect(value.nth(2)).toHaveText("R$ 375,00");
  await page.locator("#goal-initial").fill("20.000,00");
  await expect(main.locator(".kpi").first()).toContainText("O que já tem basta");
  await page.locator("#goal-initial").fill("x");
  await expect(main.getByText(/Informe valores em reais/)).toBeVisible();
});

test("Meta corrigida, link, CSV e celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("#inflation?v=1&inflation-view=goal&goal-value=50.000%2C00&goal-months=120&goal-prices=ipca");
  const main = page.locator("main");
  await expect(main.getByText(/Para comprar o que hoje custa R\$ 50\.000,00/)).toBeVisible();
  await expect.poll(() => main.locator(".js-plotly-plot").evaluate(n => n.data[0].y.length)).toBe(120);
  expect(await csvRows(page)).toBe(4);
  await noScroll(page);
});
