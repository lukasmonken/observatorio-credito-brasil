import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const data = JSON.parse(await readFile(new URL("../../data/extensions/world.json", import.meta.url), "utf8"));
const fmt = (v, d = 1) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);

test("Países mostram os valores da fonte em todos os indicadores", async ({ page }) => {
  await page.goto("#comparison");
  await page.getByRole("link", { name: "Países", exact: true }).click();
  const main = page.locator("main"), rows = main.locator(".jobs-table tbody tr");
  for (const key of Object.keys(data.indicators)) {
    await page.locator("#world-indicator").selectOption(key);
    await expect(rows).toHaveCount(data.countries.length);
    const i = data.years.indexOf(Number(await page.locator("#world-date").inputValue()));
    const sorted = data.countries.map(c => [c.name, data.series[key][c.code][i]]).filter(r => r[1] !== null).sort((a, b) => b[1] - a[1]);
    await expect(rows.first().locator("td").nth(1)).toHaveText(fmt(sorted[0][1], key === "income" ? 0 : 1));
    const brazil = data.series[key].BRA[i];
    await expect(main.locator(".kpi .value").nth(1)).toHaveText(1 + sorted.filter(r => r[1] > brazil).length + "º de " + sorted.length);
  }
});

test("Grupo, ano, países do histórico e link são preservados", async ({ page }) => {
  await page.goto("#comparison?v=1&comparison-view=world&world-indicator=gdp&world-date=2020&world-group=latin&world-a=ARG&world-b=CHL");
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Crescimento do PIB · 2020" })).toBeVisible();
  await expect(main.locator(".jobs-table tbody tr")).toHaveCount(data.countries.filter(c => c.group === "latin").length);
  await expect.poll(() => main.locator(".js-plotly-plot").evaluate(n => n.data.map(t => [t.name, t.y.at(-1)])))
    .toEqual([["Brasil", "BRA"], ["Argentina", "ARG"], ["Chile", "CHL"]].map(([name, code]) => [name, data.series.gdp[code].at(-1)]));
  await page.locator("#world-b").selectOption("ARG");
  await expect.poll(() => main.locator(".js-plotly-plot").evaluate(n => n.data.length)).toBe(2);
});

test("CSV completo e tela pequena sem rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("#comparison?v=1&comparison-view=world&world-indicator=income");
  const button = page.getByRole("button", { name: "Baixar todos os países e indicadores · CSV" });
  await expect(button).toBeVisible();
  const download = page.waitForEvent("download");
  await button.click();
  const csv = await readFile(await (await download).path(), "utf8");
  expect(csv.trim().split("\n")).toHaveLength(1 + 6 * data.countries.length * data.years.length);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
