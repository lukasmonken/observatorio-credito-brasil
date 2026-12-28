import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

const route = "#comparison?v=1&comparison-view=periods";

test("Todos os governos aparecem em ordem de data, com datas exatas e a mesma conta", async ({ page }) => {
  await page.goto(route);
  await page.locator("#period-view").selectOption("governments");
  const main = page.locator("main"), tables = main.locator(".jobs-table"), names = ["Dilma I", "Dilma II", "Temer", "Bolsonaro", "Lula III"];
  for (const n of [0, 1]) expect((await tables.nth(n).locator("tbody tr").locator("td, th").evaluateAll(cells => cells.filter(c => !c.previousElementSibling).map(c => c.textContent))).slice(0, 5)).toEqual(names);
  await expect(tables.nth(1)).toContainText("12/05/2016");
  await expect(main).toContainText("não medem o efeito de um governo");
  await expect.poll(() => main.locator(".js-plotly-plot").evaluate(n => n.layout.shapes.map(s => s.x0))).toEqual(expect.arrayContaining(["2015-01-01", "2016-05-12", "2019-01-01", "2023-01-01"]));
  // Um só traço, da mesma cor, para todos os governos.
  expect(await main.locator(".js-plotly-plot").evaluate(n => n.data.length)).toBe(1);
  await page.locator("#period-code").selectOption("24369");
  await expect(main).toContainText("Dilma I: sem todos os dados na base, que começa em 03/2012");
  await page.locator("#period-code").selectOption("22109");
  await expect(main).toContainText("O 2º trimestre de 2016 fica fora, porque teve dois governos.");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar os 12 indicadores · CSV" }).click();
  expect((await readFile(await (await download).path(), "utf8")).trim().split("\n").length).toBeGreaterThanOrEqual(1 + 12 * 5);
});

test("Recessões usam as datas do CODACE e cabem no celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(route + "&period-view=crises&period-code=22109");
  const main = page.locator("main");
  await expect(main.locator(".jobs-table").first().locator("tbody tr")).toHaveCount(2);
  await expect(main.locator(".jobs-table").nth(1)).toContainText("33 meses");
  await expect(main).toContainText("Períodos com menos de 12 meses não têm taxa por ano.");
  await expect(main.locator(".js-plotly-plot")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
