import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const data = JSON.parse(await readFile(new URL("../../data/extensions/jobs.json", import.meta.url), "utf8"));
const url = "#labor?v=1&labor-view=jobs";
const fmt = v => new RegExp("^" + ((v > 0 ? "+" : "") + new Intl.NumberFormat("pt-BR").format(v))
  .replace("+", "\\+").replace("-", "[-−]").replaceAll(".", "\\.") + "$");
const last = data.dates.length - 1;
const change = (code, back, i = last) => data.series[code][i] - data.series[code][i - back];

test("Saldo do mês, do ano e de 12 meses por setor", async ({ page }) => {
  await page.goto("#labor");
  await page.getByRole("link", { name: "Emprego com carteira" }).click();
  const main = page.locator("main"), rows = main.locator("table").first().locator("tbody tr");
  await expect(main.locator('.panel-views [aria-current="page"]')).toHaveText("Emprego com carteira");
  await expect(rows).toHaveCount(data.sectors.length);
  for (const i of [last, last - 10]) {
    await page.locator("#jobs-date").selectOption(data.dates[i]);
    const months = Number(data.dates[i].slice(5, 7));
    const kpis = main.locator(".kpi");
    await expect(kpis.nth(0).locator(".value")).toHaveText(fmt(change(data.total, 1, i)));
    await expect(kpis.nth(1).locator(".value")).toHaveText(fmt(change(data.total, months, i)));
    const [top] = [...data.sectors].sort((a, b) => change(b.code, 1, i) - change(a.code, 1, i));
    const cells = rows.first().locator("td");
    await expect(cells.first()).toHaveText(top.name);
    for (const [k, back] of [[1, 1], [2, months], [3, 12]]) await expect(cells.nth(k)).toHaveText(fmt(change(top.code, back, i)));
    await expect(cells.nth(4)).toHaveText(new Intl.NumberFormat("pt-BR").format(data.series[top.code][i]));
  }
});

test("Histórico, link e CSV mantêm o setor escolhido", async ({ page }) => {
  await page.goto(url + "&jobs-sector=28770&jobs-metric=month");
  const y = () => page.locator("main .js-plotly-plot").evaluate(n => n.data[0].y.at(-1));
  await expect.poll(y).toBeCloseTo(change(28770, 1) / 1000);
  await page.locator("#jobs-metric").selectOption("twelve");
  await page.reload();
  await expect(page.locator("#jobs-sector")).toHaveValue("28770");
  await expect.poll(y).toBeCloseTo(change(28770, 12) / 1000);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar empregos por setor · CSV" }).click();
  const csv = await readFile(await (await download).path(), "utf8");
  expect(csv.trim().split("\n")).toHaveLength(1 + 19 * data.dates.length);
  await page.setViewportSize({ width: 360, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: "Desocupação e renda" }).click();
  await expect(page.locator(".labor-kpis .kpi")).toHaveCount(4);
});

test("Primeiro ano não inventa saldo anual", async ({ page }) => {
  await page.goto(url + "&jobs-date=2020-06-01");
  await expect(page.getByText(/Sem 12 meses anteriores/)).toBeVisible();
  await expect(page.locator(".kpi .value").nth(1)).toHaveText("—");
});
