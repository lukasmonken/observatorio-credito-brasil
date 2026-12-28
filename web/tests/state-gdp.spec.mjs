import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const data = JSON.parse(await readFile(new URL("../../data/extensions/state_gdp.json", import.meta.url), "utf8"));
const format = (v, digits) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);

test("PIB dos estados mostra valores, atividades, histórico e arquivo", async ({ page }) => {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("#comparison");
  await page.getByRole("link", { name: "PIB dos estados" }).click();
  const main = page.locator("main"), last = data.years.at(-1), values = main.locator(".kpi .value");
  await page.locator("#gdp-state").selectOption("MT");
  await expect(main.getByRole("heading", { name: "Mato Grosso · " + last })).toBeVisible();
  await expect(values.first()).toHaveText("R$ " + format(data.gdp.MT.at(-1) / 1000, 1) + " bi");
  await expect(values.nth(2)).toHaveText("R$ " + format(data.per_capita.MT.at(-1), 0));
  await expect(main.locator(".jobs-table").first().locator("tbody tr")).toHaveCount(12);
  await expect(main.locator(".jobs-table").nth(1).locator("tbody tr")).toHaveCount(27);
  await page.locator("#gdp-other").selectOption("GO");
  await expect.poll(() => main.locator(".js-plotly-plot").evaluate(n => n.data.map(t => t.name))).toEqual(["Mato Grosso", "Goiás"]);
  await page.locator("#gdp-metric").selectOption("gdp");
  await expect(main.getByText("Os valores não descontam a inflação.")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar os 27 estados, todos os anos · CSV" }).click();
  expect((await readFile(await (await download).path(), "utf8")).trim().split("\n")).toHaveLength(1 + 28 * data.years.length);
  expect(errors).toEqual([]);
});

test("Ano sem atividades explica a falta, e a tela cabe no celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("#comparison?v=1&comparison-view=gdp&gdp-state=AP&gdp-year=2016");
  await expect(page.getByRole("heading", { name: "Amapá · 2016" })).toBeVisible();
  await expect(page.getByText("publica todas as atividades nesta base a partir de 2022")).toBeVisible();
  await expect(page.locator("main .js-plotly-plot")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: "Ver o retrato do estado" }).click();
  await expect(page.locator("#portrait-state")).toHaveValue("AP");
});
