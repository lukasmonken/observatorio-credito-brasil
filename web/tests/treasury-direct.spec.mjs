import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const base = JSON.parse(await readFile(new URL("../../data/extensions/treasury_direct.json", import.meta.url), "utf8"));

test("Tesouro Direto mostra taxas, tipos, histórico e arquivo", async ({ page }) => {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("#inflation?v=1&inflation-view=direct");
  const main = page.locator("main"), rows = main.locator(".jobs-table").first().locator("tbody tr");
  const later = t => /Renda|Educa/.test(t.kind);
  await expect(main.locator(".kpis").first().locator(".value")).toHaveCount(3);
  await expect(rows).toHaveCount(base.titles.filter(t => t.offered && !later(t)).length);
  await page.locator("#direct-group").selectOption("later");
  await expect(rows).toHaveCount(base.titles.filter(t => t.offered && later(t)).length);
  await page.locator("#direct-scope").selectOption("all");
  await page.locator("#direct-group").selectOption("all");
  await expect(rows).toHaveCount(base.titles.length);
  await page.locator("#direct-metric").selectOption("price");
  await expect(main.getByText("quem vende antes do vencimento")).toBeVisible();
  await expect(main.locator(".js-plotly-plot").last()).toBeVisible();
  await expect(main.getByRole("heading", { name: "Inflação implícita mês a mês" })).toBeVisible();
  await page.locator("#direct-term").selectOption("5");
  await expect(main.locator(".js-plotly-plot")).toHaveCount(3);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar todos os títulos e o histórico · CSV" }).click();
  expect((await readFile(await (await download).path(), "utf8")).trim().split("\n")).toHaveLength(1 + base.titles.reduce((n, t) => n + t.history.length, 0));
  expect(await main.innerText()).not.toMatch(/\b(null|undefined|NaN)\b/);
  await page.setViewportSize({ width: 360, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: "Simular um investimento até o vencimento" }).click();
  await expect(page.locator("#bonds-value")).toHaveValue("1.000,00");
  expect(errors).toEqual([]);
});

test("Simulação responde à inflação e recusa valores inválidos", async ({ page }) => {
  await page.goto("#calculators?v=1&calculators-view=bonds&bonds-ipca=4%2C00&bonds-selic=10%2C00");
  const net = page.locator("main .kpi .value").first(), before = await net.textContent();
  await page.locator("#bonds-ipca").fill("8,00");
  await page.locator("#bonds-ipca").press("Tab");
  await expect(net).not.toHaveText(before);
  await page.locator("#bonds-selic").fill("abc");
  await page.locator("#bonds-selic").press("Tab");
  await expect(page.getByText("Informe a Selic e a inflação em porcentagem")).toBeVisible();
});

test("Curva de juros troca de título e não muda os gráficos incorporados", async ({ page }) => {
  await page.goto("#inflation?v=1&inflation-view=direct");
  const main = page.locator("main"), plots = main.locator(".js-plotly-plot");
  await expect(plots).toHaveCount(3);
  expect(await plots.first().evaluate(n => [n.data.length, n.data.every(t => t.mode === "lines+markers")])).toEqual([3, true]);
  await expect(main.getByRole("heading", { name: "Juros embutidos em cada período" })).toBeVisible();
  // A curva não tem incorporação. A inflação implícita continua a ser o primeiro gráfico incorporado.
  await expect(main.locator(".chart-wrap").first().getByRole("button", { name: "Incorporar" })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Incorporar" })).toHaveCount(2);
  // A tabela inteira cabe no celular, sem rolagem lateral.
  await page.setViewportSize({ width: 360, height: 800 });
  const wrap = main.locator(".jobs-table").nth(1).locator(".table-wrap");
  await expect(wrap).toContainText("Até 0");
  await expect.poll(() => wrap.evaluate(n => n.scrollWidth - n.clientWidth)).toBeLessThanOrEqual(0);
  await page.locator("#direct-curve").selectOption("ipca");
  await expect(main.getByText("ganho além da inflação que o mercado exige")).toBeVisible();
  await expect(main.getByRole("heading", { name: "Juros embutidos em cada período" })).toHaveCount(0);
  await expect(plots).toHaveCount(3);
  // Endereço criado antes da curva: precisa abrir o mesmo gráfico de sempre.
  await page.goto("embed.html#inflation?v=1&inflation-view=direct");
  await expect(page.getByRole("heading", { name: "Inflação implícita e IPCA" })).toBeVisible();
  await expect(page.locator(".js-plotly-plot")).toBeVisible();
});
