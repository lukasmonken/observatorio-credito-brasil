import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const base = JSON.parse(await readFile(new URL("../../data/extensions/pix.json", import.meta.url), "utf8"));

test("Pix mostra país, estados, fraudes e arquivos", async ({ page }) => {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("#activity");
  await page.getByRole("link", { name: "Pix", exact: true }).click();
  const main = page.locator("main"), plots = main.locator(".js-plotly-plot");
  await expect(main.locator(".kpi .value")).toHaveCount(6);
  await expect(main.locator(".jobs-table").nth(1).locator("tbody tr")).toHaveCount(28);
  await expect(plots).toHaveCount(2);
  for (const metric of ["value", "average", "fraud", "returned"]) {
    await page.locator("#pix-metric").selectOption(metric);
    await expect(plots).toHaveCount(2);
  }
  await expect(main.getByText("Golpes não reclamados ficam fora.")).toBeVisible();
  await page.locator("#pix-state").selectOption("AM");
  await page.locator("#pix-other").selectOption("RS");
  await page.locator("#pix-local").selectOption("firms");
  await expect.poll(() => plots.nth(1).evaluate(n => n.data.map(t => t.name))).toEqual(["Amazonas", "Rio Grande do Sul"]);
  expect(await main.innerText()).not.toMatch(/\b(null|undefined|NaN)\b/);
  for (const [name, lines] of [["Baixar Brasil, todos os meses · CSV", base.dates.length], ["Baixar os 27 estados, todos os meses · CSV", 27 * base.dates.length]]) {
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name }).click();
    expect((await readFile(await (await download).path(), "utf8")).trim().split("\n")).toHaveLength(1 + lines);
  }
  expect(errors).toEqual([]);
});

test("Primeiro mês do Pix abre sem dados anteriores e cabe no celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("#activity?v=1&activity-view=pix&pix-date=2020-11-01&pix-state=SP&pix-other=SP");
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Pix no Brasil · 11/2020" })).toBeVisible();
  await expect(main.getByText("Sem 12 meses anteriores")).toHaveCount(2);
  await expect(main.getByRole("heading", { name: /^Fraudes no Pix/ })).toHaveCount(0);
  await expect(main.getByRole("heading", { name: "Como o Brasil paga · 10/2020 a 12/2020" })).toBeVisible();
  await expect(main.locator(".js-plotly-plot")).toHaveCount(2);
  expect(await main.innerText()).not.toMatch(/\b(null|undefined|NaN)\b/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
