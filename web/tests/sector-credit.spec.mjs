import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const data = JSON.parse(await readFile(new URL("../../data/extensions/sector_credit.json", import.meta.url), "utf8"));
const last = data.dates.length - 1, one = v => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v);

test("Setores, atividades e histórico usam os valores da fonte", async ({ page }) => {
  await page.goto("#composition");
  await page.getByRole("link", { name: "Crédito por atividade" }).click();
  const main = page.locator("main"), tables = main.locator(".jobs-table");
  await expect(tables.first().locator("tbody tr")).toHaveCount(7);
  const row = tables.first().locator("tbody tr").filter({ hasText: "Comércio" });
  const commerce = data.series[22036];
  await expect(row.locator("td").nth(1)).toHaveText(one(commerce[last] / 1000));
  await expect(row.locator("td").nth(3)).toContainText(one(Math.abs(100 * (commerce[last] / commerce[last - 12] - 1))));
  for (const sector of data.sectors.filter(s => s.activities.length)) {
    await page.locator("#sector-group").selectOption(sector.key);
    await expect(tables.nth(1).locator("tbody tr")).toHaveCount(sector.activities.length);
  }
  await page.locator("#sector-item").selectOption("27743");
  await expect.poll(() => main.locator(".js-plotly-plot").evaluate(n => [n.data[0].y.length, n.data[0].y.at(-1)]))
    .toEqual([data.dates.length, data.series[27743][last] / 1000]);
  await page.reload();
  await expect(page.locator("#sector-item")).toHaveValue("27743");
});

test("Primeiro ano sem variação, CSV e celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("#composition?v=1&composition-view=sectors&sector-date=2012-06-01&sector-metric=growth");
  const main = page.locator("main");
  await expect(main.getByText(/Sem 12 meses anteriores nesta referência/)).toBeVisible();
  await expect(main.locator(".kpi .value").nth(2)).toHaveText("—");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar crédito por atividade · CSV" }).click();
  const csv = await readFile(await (await download).path(), "utf8");
  expect(csv.trim().split("\n")).toHaveLength(1 + 5 * (7 + data.sectors.reduce((n, s) => n + s.activities.length, 0)));
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
