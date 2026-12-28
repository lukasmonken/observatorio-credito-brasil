import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { retailRows } from "../src/state-retail.js";

const data = JSON.parse(await readFile(new URL("../../data/extensions/state_retail.json", import.meta.url), "utf8"));
const one = v => { const t = Math.abs(v).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }); return (t === "0,0" ? "" : v > 0 ? "+" : "−") + t; };

test("Vendas do comércio mostram estado, lista, histórico e arquivo", async ({ page }) => {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("#comparison");
  await page.getByRole("link", { name: "Vendas do comércio" }).click();
  const main = page.locator("main"), { brazil, states } = retailRows(data, data.dates.length - 1), me = states.find(s => s.id === "PE");
  await page.locator("#retail-state").selectOption("PE");
  await expect(main.locator(".kpi .value")).toHaveText([me.twelve, me.before, me.month].map(v => one(v) + "%"));
  const rows = main.locator(".jobs-table").first().locator("tbody tr");
  await expect(rows).toHaveCount(28);
  await expect(rows.first().locator("td.numeric")).toHaveText([brazil.twelve, brazil.year, brazil.before, brazil.month].map(one));
  await page.locator("#retail-other").selectOption("CE");
  await page.locator("#retail-metric").selectOption("index");
  await expect.poll(() => main.locator(".js-plotly-plot").evaluate(n => n.data.map(t => t.name))).toEqual(["Pernambuco", "Ceará"]);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar os 27 estados, todos os meses · CSV" }).click();
  expect((await readFile(await (await download).path(), "utf8")).trim().split("\n")).toHaveLength(1 + 28 * data.dates.length);
  expect(errors).toEqual([]);
});

test("Mês antigo pelo link e tela no celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("#comparison?v=1&comparison-view=retail&retail-state=AP&retail-date=2001-12-01");
  await expect(page.getByRole("heading", { name: "Amapá · 12/2001" })).toBeVisible();
  await expect(page.locator("main .js-plotly-plot")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: "Ver o retrato do estado" }).click();
  await expect(page.locator("#portrait-state")).toHaveValue("AP");
});
