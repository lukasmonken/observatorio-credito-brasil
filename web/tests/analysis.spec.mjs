import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const read = file => JSON.parse(readFileSync(new URL("../generated/" + file, import.meta.url), "utf8"));
const data = read(read("site.json").data);
const fmt = value => value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

test("Contexto no resumo e no Explorador acompanha indicador, transformação, calendário e recorte", async ({page}) => {
  await page.goto("#overview?v=1&panorama-code=432");
  const panel = page.locator(".history-context");
  await expect(panel).toHaveCount(1);
  await expect(page.locator(".overview-kpis .history-context")).toHaveCount(0);
  await panel.locator("summary").click();
  const rows = data.rows.filter(r => r.code === 432).slice(-120);
  const current = rows.at(-1).original;
  await expect(panel.locator("summary")).toContainText(fmt(current) + "% a.a.");
  await expect(panel.locator("dt + dd").nth(1)).toHaveText(fmt(rows.reduce((s, r) => s + r.original, 0) / 120) + "% a.a.");
  await expect(panel.getByRole("meter")).toHaveJSProperty("value", 100 * rows.filter(r => r.original < current).length / 120);
  await page.locator("#overview-window").focus();
  await page.locator("#overview-window").selectOption("5");
  await expect(panel).toContainText("60 observações");
  await expect(page.locator("#overview-window")).toBeFocused();
  await page.locator("#panorama-code").selectOption("22109");
  await expect(panel).toContainText("20 observações");
  await expect(panel.locator("summary")).toContainText("º tri/");
  await page.locator("#panorama-code").selectOption("21084");
  await expect(panel).toContainText("regra contábil");
  await page.goto("#explorer?v=1&explorer-code=433&explorer-metric=inflation12&explorerstart=2021-01-01&explorerend=2021-04-01");
  await panel.locator("summary").click();
  await expect(panel).toContainText("4 observações");
  await page.locator("#explorer-metric").selectOption("inflation_ytd");
  await expect(panel).toContainText("pelo menos duas");
  await expect(panel.locator("meter")).toHaveCount(0);
});

test("Nominal e real compara a mesma série no mesmo eixo e exporta os valores do recorte", async ({page}) => {
  // Um início igual ao padrão, os últimos 60 meses, acompanharia a troca de indicador. Por isso, 2012.
  await page.goto("#explorer?v=1&explorer-code=20539&explorerstart=2012-01-01&explorerend=2012-06-01");
  await page.getByRole("link", { name: "Comparar valores nominais e reais" }).click();
  await expect(page.locator("#money-code")).toHaveValue("20539");
  await expect(page.locator("#moneyend")).toHaveValue("2012-06-01");
  const chart = page.locator(".money-chart .js-plotly-plot");
  const samples = data.rows.filter(r => r.code === 20539 && r.date >= "2012-01-01" && r.date <= "2012-06-01");
  const traces = () => chart.evaluate(n => n.data.map(t => [t.yaxis, t.y]));
  await expect(chart).toBeVisible();
  expect(await traces()).toEqual([["y", samples.map(r => r.original)], ["y", samples.map(r => r.real)]]);
  await page.locator("#money-metric").selectOption("growth");
  await expect(chart).toBeVisible();
  const growth = await traces();
  for (const [i, r] of samples.entries()) expect(growth[1][1][i]).toBeCloseTo(r.real_yoy_pct, 9);
  await page.locator("#money-code").selectOption("primary");
  await expect(page.locator("#money-metric option[value=growth]")).toHaveCount(0);
  await page.locator("#money-metric").selectOption("difference");
  await page.reload();
  await expect(page.locator("#money-code")).toHaveValue("primary");
  await expect(page.locator("#money-metric")).toHaveValue("difference");
  await expect(chart).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar comparação · CSV" }).click();
  const csv = readFileSync(await (await download).path(), "utf8").split("\r\n");
  expect(csv).toHaveLength(7);
  expect(csv[0]).toContain("Nominal (R$ milhões)");
  expect(csv[1]).toContain(data.manifest.price_base_month);
  expect(csv[1]).toContain("Tesouro Nacional");
  await page.locator("#moneystart").selectOption("2012-10-01");
  await expect(page.locator(".message.alert").last()).toContainText("início antes do fim");
  await expect(chart).toHaveCount(0);
});

test("Rubricas mensais do Tesouro levam à comparação real correspondente", async ({page}) => {
  await page.goto("#fiscal?v=1&fiscal-view=tesouro&treasury-chart=expense");
  await page.getByRole("link", {name: "Despesa total · Comparar valores mensais pelo IPCA"}).click();
  await expect(page.locator("#money-code")).toHaveValue("expense");
  await expect(page.locator(".money-chart .js-plotly-plot")).toBeVisible();
});
