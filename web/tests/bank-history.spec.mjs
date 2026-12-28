import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const history = JSON.parse(await readFile(new URL("../../data/extensions/bank_rates_history.json", import.meta.url), "utf8"));
const fmt = v => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
const route = "#ifdata?v=1&ifdata-view=rates&rates-product=personal", closed = history.dates.filter(d => d <= history.complete.W);
const label = d => d.slice(5, 7) + "/" + d.slice(0, 4);
const value = (code, date, id = "personal") => { const [first, ...v] = history.series[id][code] || [0]; return v[history.dates.indexOf(date) - first] ?? null; };
const mean = values => 100 * ((values.reduce((s, v) => s + (1 + v / 100) ** (1 / 12), 0) / values.length) ** 12 - 1);
const table = page => page.locator(".rates-table tbody tr");

test("Médias de 2, 3, 6 e 12 meses por instituição", async ({ page }) => {
  await page.goto(route);
  for (const n of [2, 3, 6, 12]) {
    await page.locator("#rates-period").selectOption(String(n));
    const months = closed.slice(-n);
    const wanted = Object.keys(history.series.personal).map(code => months.map(d => value(code, d)).filter(v => v !== null)).filter(v => v.length)
      .map(v => [mean(v), v.length + " de " + n]).sort((a, b) => a[0] - b[0]);
    // A tabela mostra 100 linhas por vez.
    await expect(table(page)).toHaveCount(Math.min(100, wanted.length));
    const last = Math.min(100, wanted.length) - 1, h = wanted.length >> 1;
    const middle = wanted.length % 2 ? wanted[h][0] : (wanted[h - 1][0] + wanted[h][0]) / 2;
    await expect(page.locator("main .kpi .value")).toHaveText([wanted[0][0], middle, wanted.at(-1)[0]].map(v => fmt(v) + "% a.a."));
    await expect(table(page).nth(last).locator("td").nth(1)).toHaveText(fmt(wanted[last][0]));
    await expect(table(page).nth(last).locator("td").nth(3)).toHaveText(wanted[last][1]);
    await expect(page.locator("main h3").first()).toContainText(label(months[0]) + " a " + label(months.at(-1)));
  }
  await expect(page).toHaveURL(/rates-period=12/);
});

test("Último mês, mês em andamento e mês escolhido no calendário", async ({ page }) => {
  await page.goto(route + "&rates-period=1");
  const count = date => Object.keys(history.series.personal).filter(code => value(code, date) !== null).length;
  await expect(page.locator("main h3").first()).toContainText(label(closed.at(-1)));
  await expect(table(page)).toHaveCount(Math.min(100, count(closed.at(-1))));
  const open = history.dates.at(-1);
  if (open > history.complete.W) {
    await page.locator("#rates-period").selectOption("current");
    await expect(page.locator("main h3").first()).toContainText(label(open) + ", até " + history.until.split("-").reverse().join("/"));
    await expect(table(page)).toHaveCount(Math.min(100, count(open)));
  }
  await page.locator("#rates-period").selectOption("month");
  await page.locator("#rates-month-button").click();
  await page.getByRole("dialog").getByRole("button", { name: "Ano anterior" }).click();
  await page.getByRole("dialog").locator(".month-cell:not(:disabled)").first().click();
  const picked = await page.locator("#rates-month").inputValue();
  expect(picked < closed.at(-1)).toBe(true);
  await expect(table(page)).toHaveCount(Math.min(100, count(picked)));
  await page.reload();
  await expect(page.locator("#rates-month")).toHaveValue(picked);
  // Imóveis não têm mês em andamento. A escolha volta para o mais recente.
  await page.goto(route + "&rates-period=current");
  await page.locator("#rates-product").selectOption("home_market");
  await expect(page.locator("#rates-period")).toHaveValue("week");
  await expect(table(page).first()).toBeVisible();
});

test("Gráfico compara o banco com a taxa do meio e o histórico pode ser baixado", async ({ page }) => {
  const code = "00000000";
  await page.goto(route + "&rates-period=12&rates-bank=" + code);
  const lines = await page.locator("main .js-plotly-plot").evaluate(n => n.data.map(t => [...t.y]));
  expect(lines).toHaveLength(2);
  expect(lines[1]).toEqual(closed.map(d => value(code, d)));
  await expect(page.locator(".bank-summary tbody tr").first()).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar histórico deste tipo · CSV" }).click();
  const csv = await readFile(await (await download).path(), "utf8");
  const cells = Object.values(history.series.personal).flatMap(([, ...v]) => v).filter(v => v !== null).length;
  expect(csv.trim().split("\n")).toHaveLength(1 + cells);
  expect(await page.locator("main").innerText()).not.toMatch(/\b(null|undefined|NaN)\b/);
});

test("Períodos cabem no celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const period of ["week", "12", "month"]) {
    await page.goto(route + "&rates-bank=00000000&rates-period=" + period);
    await expect(table(page).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), period).toBe(true);
  }
});
