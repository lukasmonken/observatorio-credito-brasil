import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const route = "#comparison?v=1&comparison-view=periods";

test("Governos comparam o mesmo número de meses e registram cortes e fontes no CSV", async ({ page }) => {
  await page.goto("#comparison");
  await page.locator(".panel-views").getByRole("link", { name: "Governos e períodos" }).click();
  await expect(page.locator("#period-window")).toHaveValue("matched");
  await page.locator("#period-a").selectOption("dilma-2");
  await page.locator("#period-b").selectOption("temer");
  await expect(page.locator(".period-cards small").first()).toHaveText("01/2015–04/2016 · 16 meses");
  await expect(page.locator(".period-cards small").nth(1)).toHaveText("06/2016–09/2017 · 16 meses");
  await expect(page.locator("main")).toContainText("Maio de 2016 foi um mês de transição");
  await expect(page.locator(".period-chart .chart-export")).toBeVisible();
  const graph = await page.locator(".period-chart .js-plotly-plot").evaluate(node => ({
    axis: node.layout.xaxis.type, title: node.layout.xaxis.title.text,
    traces: node.data.map(t => [t.x[0], t.x.at(-1), t.customdata[0], t.customdata.at(-1)]),
  }));
  expect(graph).toEqual({ axis: "linear", title: "Mês do período",
    traces: [[1, 16, "01/2015", "04/2016"], [1, 16, "06/2016", "09/2017"]] });
  await page.locator(".period-chart").getByText("Ver histórico em tabela").click();
  await expect(page.locator(".period-chart tbody tr")).toHaveCount(16);
  const wait = page.waitForEvent("download");
  await page.getByRole("button", {name: "Baixar períodos · CSV"}).click();
  const rows = readFileSync(await (await wait).path(), "utf8").trim().split("\r\n");
  expect(rows).toHaveLength(33);
  expect(rows[0]).toContain("Fim solicitado");
  expect(rows[0]).toContain("Identificador da coleta");
  expect(rows[1]).toContain("A · Dilma II");
  expect(rows.at(-1)).toContain('"B · Temer";"2016-06-01";"2017-09-01";"2016-06-01";"2018-12-01"');
  await page.locator("#period-window").selectOption("full");
  await expect(page.locator(".period-cards .value").last()).toHaveText("—");
  await expect(page.locator(".period-cards small").last()).toContainText("Durações diferentes");
  await page.locator(".panel-views").getByRole("link", { name: "Base 100" }).click();
  await expect(page.locator("#comparisonstart")).toBeVisible();
});

test("Períodos personalizados preservam filtros, trimestres e advertência contábil", async ({ page }) => {
  await page.goto(route + "&period-code=22109&period-a=custom&period-b=custom" +
    "&period-a-start=2019-02-01&period-a-end=2019-11-01&period-b-start=2023-01-01&period-b-end=2023-06-01");
  await expect(page.locator(".period-cards small").first()).toHaveText("04/2019–09/2019 · 2 trimestres");
  await expect(page.locator(".period-chart .chart-export")).toBeVisible();
  await page.locator("#period-a-end").selectOption("2019-01-01");
  await expect(page.locator("main")).toContainText("Confira as datas");
  await expect(page.locator(".period-chart")).toHaveCount(0);
  await page.locator("#period-a-end").selectOption("2019-12-01");
  await page.locator("#period-b-start").selectOption("2025-01-01");
  await page.locator("#period-b-end").selectOption("2025-06-01");
  await page.locator("#period-code").selectOption("21084");
  await page.reload();
  await expect(page.locator("#period-a-start")).toHaveValue("2019-02-01");
  await expect(page.locator("#period-b-end")).toHaveValue("2025-06-01");
  await expect(page.locator(".period-cards .value").last()).toHaveText("—");
  await expect(page.locator(".methodology-break")).toContainText("jan/2025");
  await expect(page.locator(".period-chart .chart-export")).toBeVisible();
});
