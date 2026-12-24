import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const site = JSON.parse(await readFile(new URL("../dist/site.json", import.meta.url), "utf8"));
const data = JSON.parse(await readFile(new URL("../dist/" + site.data, import.meta.url), "utf8"));
// Recalcula aqui, sem usar o código da página.
const series = [29037, 29034, 21084].map(code => new Map(data.rows
  .filter(r => r.code === code && r.original != null).map(r => [r.date, r.original])));
const dates = [...series[0].keys()].filter(d => series.every(s => s.has(d))).sort();
const position = (s, d) => {
  const all = dates.map(x => s.get(x)), low = Math.min(...all);
  return 100 * (s.get(d) - low) / (Math.max(...all) - low);
};
const index = d => series.reduce((sum, s) => sum + position(s, d), 0) / 3;
const fmt = (v, digits) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);

test("Pressão financeira confere com as três séries e identifica o cálculo próprio", async ({ page }) => {
  await page.goto("#family");
  await page.getByRole("link", { name: "Pressão financeira", exact: true }).click();
  const main = page.locator("main"), kpis = main.locator(".kpi .value");
  await expect(main.getByText(/não é estatística oficial/)).toBeVisible();
  await expect(main.locator("#pressure-accounting")).toBeVisible();
  for (const date of [dates.at(-1), "2020-09-01"]) {
    await page.locator("#pressure-date").selectOption(date);
    await expect(kpis).toHaveText([fmt(index(date), 1), ...series.map(s => fmt(s.get(date), 2) + "%")]);
    await expect.poll(() => main.locator(".js-plotly-plot").evaluate(n => n.data.map(t => t.y.at(-1))))
      .toEqual([expect.closeTo(index(date), 6), expect.closeTo((position(series[0], date) + position(series[1], date)) / 2, 6)]);
  }
  await expect(main.locator("#pressure-accounting")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#pressure-date")).toHaveValue("2020-09-01");
  await page.locator("#pressure-date").selectOption(dates[0]);
  await expect(kpis.first()).toHaveText(fmt(index(dates[0]), 1));
  await expect(main.getByText(/Um ano antes/)).toHaveCount(0);
});

test("CSV, celular e volta aos indicadores", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("#family?v=1&family-view=pressure");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar indicador · CSV" }).click();
  const csv = await readFile(await (await download).path(), "utf8");
  expect(csv.trim().split("\n")).toHaveLength(1 + dates.length);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: "Indicadores", exact: true }).click();
  await expect(page.locator("main .js-plotly-plot")).toHaveCount(4);
});
