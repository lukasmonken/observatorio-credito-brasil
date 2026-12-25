import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const read = async name => JSON.parse(await readFile(new URL("../../data/extensions/" + name + ".json", import.meta.url), "utf8"));
const [housing, rates] = [await read("housing"), await read("bank_rates")];
const fmt = v => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
const fixed = "&home-rent=2.732%2C29&home-rate=11%2C68&home-tr=1%2C2&home-inflation=5&home-invest=10";

test("Aluguel e juros iniciais vêm das bases e mudam com a cidade", async ({ page }) => {
  await page.goto("#activity");
  await page.getByRole("link", { name: "Financiar ou alugar" }).click();
  const main = page.locator("main"), rows = rates.products.find(p => p.id === "home_market").rows.map(r => r[2]).sort((a, b) => a - b);
  const middle = (rows[Math.floor((rows.length - 1) / 2)] + rows[Math.ceil((rows.length - 1) / 2)]) / 2;
  await expect(main).toContainText("juros de " + fmt(middle) + "% ao ano mais a TR");
  for (const [option, key] of [["Índice FipeZAP", "Índice FipeZAP"], ["Salvador", "Salvador"]]) {
    await page.locator("#home-city").selectOption(option);
    await expect(main).toContainText("aluguel de R$ " + fmt(500000 * housing.prices.rent[key].at(-1)[1] / housing.prices.sale[key].at(-1)[1]));
  }
});

test("Resultado confere com o cálculo independente e reage às premissas", async ({ page }) => {
  await page.goto("#activity?v=1&activity-view=home" + fixed);
  const main = page.locator("main"), value = main.locator(".kpi .value");
  await expect(value.nth(0)).toHaveText("R$ 315.549");
  await expect(value.nth(1)).toHaveText("R$ 361.160");
  await expect(main.locator(".jobs-table").first().locator("tbody tr")).toHaveCount(3);
  await expect.poll(() => main.locator(".js-plotly-plot").evaluate(n => n.data.map(t => t.y.length))).toEqual([30, 30]);
  await page.getByText("Mudar as premissas").click();
  await page.locator("#home-invest").fill("5");
  await expect(value.nth(1)).not.toHaveText("R$ 361.160");
  // O painel continua aberto e com o foco no campo depois de recalcular.
  await expect(page.locator("#home-invest")).toBeFocused();
  await page.locator("#home-years").selectOption("10");
  await expect(page.locator("#home-horizon option")).toHaveCount(2);
});

test("Entradas inválidas, compra à vista, CSV e celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("#activity?v=1&activity-view=home" + fixed);
  const main = page.locator("main");
  await expect(main.locator(".js-plotly-plot")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar simulação · CSV" }).click();
  expect((await readFile(await (await download).path(), "utf8")).trim().split("\n")).toHaveLength(31);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.locator("#home-down").fill("500.000,00");
  await expect(main.getByRole("heading", { name: "Compra à vista" })).toBeVisible();
  await page.locator("#home-down").fill("600.000,00");
  await expect(main.getByText(/não pode ser maior/)).toBeVisible();
  await page.locator("#home-down").fill("0");
  await expect(main.getByText(/pelo menos 20%/)).toBeVisible();
  await page.locator("#home-rate").fill("0");
  await expect(main.getByText(/precisam ser maiores que zero/)).toBeVisible();
  await page.locator("#home-price").fill("x");
  await expect(main.getByText(/Informe valores em reais/)).toBeVisible();
});

test("Digitar logo depois de abrir as premissas mantém o painel aberto e o foco", async ({ page }) => {
  await page.goto("#activity?v=1&activity-view=home");
  await page.locator("#home-invest").waitFor({ state: "attached" });
  await page.evaluate(() => {
    const field = document.querySelector("#home-invest");
    field.closest("details").querySelector("summary").click();
    field.focus();
    field.value = "5";
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.locator("#home-invest")).toBeFocused();
});
