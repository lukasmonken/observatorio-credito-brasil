import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const treasury = JSON.parse(readFileSync(new URL("../../data/treasury/central.json", import.meta.url), "utf8"));
const latest = treasury.rows.at(-1);
const route = "#fiscal?v=1&fiscal-view=tesouro";
const format = value => (value / 1000).toLocaleString("pt-BR", {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
}).replace("-", "−");

test("Contas públicas separa o RTN do BCB e detalha as duas composições", async ({ page }) => {
  await page.goto("#fiscal");
  await expect(page.locator(".fiscal-kpis .kpi")).toHaveCount(5);
  await page.getByRole("link", {name: "Receitas e despesas · Tesouro"}).click();
  await expect(page.locator("#metadata")).toContainText("Tesouro Nacional");
  await expect(page.locator(".fiscal-kpis")).toHaveCount(0);
  await expect(page.locator(".treasury-cards .value")).toHaveText(
    [latest.net, latest.expense, latest.primary].map(v => "R$ " + format(v) + " bi"),
  );
  await expect(page.locator(".treasury-cards .kpi").last()).toContainText(
    latest.primary > 0 ? "Superávit" : latest.primary < 0 ? "Déficit" : "Equilíbrio",
  );
  await expect(page.locator(".treasury-chart .chart-export")).toBeVisible();
  expect(await page.locator(".js-plotly-plot").evaluate(plot => plot.data.map(s => s.y.at(-1))))
    .toEqual([latest.net / 1000, latest.expense / 1000]);
  for (const [title, label, value] of [
    ["Composição da receita total", "Arrecadação líquida do RGPS", latest.pensions],
    ["Composição da despesa total", "Despesas do Executivo sujeitas à programação financeira", latest.programmed],
  ]) {
    await page.locator("summary").filter({hasText: title}).click();
    const row = page.getByRole("row").filter({hasText: label});
    await expect(row.locator(".numeric").first()).toHaveText(format(value));
  }
  await page.getByRole("link", {name: "Dívidas e resultados · BCB"}).click();
  await expect(page.locator("#metadata")).toContainText("Banco Central do Brasil");
  await expect(page.locator(".fiscal-kpis .kpi")).toHaveCount(5);
});

test("Tesouro soma antes do recorte, compartilha e exporta os valores em milhões", async ({ page }) => {
  await page.goto(route);
  await page.locator("#treasurystart").selectOption(latest.date);
  await page.locator("#treasury-chart").selectOption("primary");
  for (const [mode, n] of [["year", Number(latest.date.slice(5, 7))], ["rolling", 12]]) {
    await page.locator("#treasury-period").selectOption(mode);
    const expected = treasury.rows.slice(-n).reduce((s, row) => s + row.primary, 0);
    await expect(page.locator(".treasury-cards .value").last()).toHaveText("R$ " + format(expected) + " bi");
    await expect(page.locator(".treasury-chart .chart-export")).toBeVisible();
    expect(await page.locator(".js-plotly-plot").evaluate(plot => plot.data[0].y)).toEqual([expected/1000]);
    await expect(page.locator(".js-plotly-plot .point")).toHaveCount(1);
  }
  const shared = await page.locator("#share-url").inputValue();
  await page.goto(shared);
  await page.reload();
  await expect(page.locator("#treasury-period")).toHaveValue("rolling");
  await expect(page.locator("#treasury-chart")).toHaveValue("primary");
  await expect(page.locator("#treasurystart")).toHaveValue(latest.date);
  const pending = page.waitForEvent("download");
  await page.getByRole("button", {name: "Baixar receitas e despesas · CSV"}).click();
  const file = await pending;
  const lines = readFileSync(await file.path(), "utf8").trim().split("\r\n");
  expect(lines).toHaveLength(2);
  expect(lines[0]).toContain('"Receita líquida";"Despesa total"');
  expect(lines[1]).toContain('"' + treasury.rows.at(-12).date + '";"Últimos 12 meses"');
  expect(lines[1]).toContain(treasury.sha256);
  expect(lines[1]).toContain(String(treasury.rows.slice(-12).reduce((s, r) => s + r.primary, 0)).replace(".", ","));
});

test("Tesouro preserva os filtros em período invertido e não preenche janelas incompletas", async ({ page }) => {
  await page.setViewportSize({width: 320, height: 800});
  await page.goto(route);
  await page.locator("#theme-toggle").click();
  await page.locator("#treasuryend").selectOption("1997-01-01");
  await expect(page.locator("main")).toContainText("O início do histórico deve ser anterior");
  await page.locator("#treasurystart").selectOption("1997-01-01");
  await page.locator("#treasury-period").selectOption("rolling");
  await expect(page.locator(".treasury-cards .value")).toHaveText(["Sem dados", "Sem dados", "Sem dados"]);
  await expect(page.locator("main")).toContainText("Janela incompleta");
  await page.getByRole("link", {name: "Ver histórico desde 01/1997"}).click();
  await page.locator("#treasury-reference").selectOption("1997-12-01");
  await expect(page.locator(".treasury-cards")).not.toContainText("Sem dados");
  await expect(page.locator(".treasury-chart .chart-export")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
