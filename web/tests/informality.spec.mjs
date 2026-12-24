import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const data = JSON.parse(await readFile(new URL("../../data/extensions/informality.json", import.meta.url), "utf8"));
const { rates, people, places } = data.series, last = data.dates.length - 1, q = data.quarters.length - 1;
const keys = ["informality", "underuse", "discouraged"];
const fmt = v => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v);
const states = places.filter(p => p.level === "N3");

test("Três medidas no Brasil e nos estados seguem a base publicada", async ({ page }) => {
  await page.goto("#labor");
  await page.getByRole("link", { name: "Informalidade e subutilização" }).click();
  const main = page.locator("main"), kpis = main.locator(".kpi");
  for (const i of [last, last - 15]) {
    await page.locator("#informal-date").selectOption(data.dates[i]);
    await expect(kpis.locator(".value")).toHaveText(keys.map(k => fmt(rates[k][i]) + "%"));
    await expect(kpis.nth(1)).toContainText(fmt(people.underuse[i] / 1000) + " milhões de pessoas · Um ano antes: " + fmt(rates.underuse[i - 12]) + "%");
  }
  for (const key of ["informality", "underuse"]) {
    await page.locator("#informal-metric").selectOption(key);
    const [top] = [...states].sort((a, b) => b[key][q] - a[key][q] || a.name.localeCompare(b.name, "pt-BR"));
    const rows = main.locator(".states-table table").first().locator("tbody tr");
    await expect(rows).toHaveCount(27);
    await expect(rows.first().locator("td").nth(0)).toHaveText(top.name);
    await expect(rows.first().locator("td").nth(1)).toHaveText(fmt(top[key][q]));
  }
  // O intervalo que o IBGE não publica fica vazio no gráfico.
  await expect.poll(() => main.locator(".js-plotly-plot").first().evaluate(n =>
    n.data[0].x.filter((_, i) => n.data[0].y[i] == null))).toEqual(["2015-10-01", "2015-11-01"]);
});

test("Histórico do estado, link, CSV e celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("#labor?v=1&labor-view=informality&informal-place=N3-29&informal-metric=discouraged");
  const bahia = places.find(p => p.code === 29);
  await expect.poll(() => page.locator("main .js-plotly-plot").nth(1).evaluate(n => n.data.map(t => t.y.at(-1))))
    .toEqual([bahia.discouraged[q], places.find(p => p.level === "N1").discouraged[q]]);
  for (const [name, lines] of [["Baixar Brasil · CSV", data.dates.length], ["Baixar estados e regiões · CSV", 33 * data.quarters.length]]) {
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name }).click();
    const csv = await readFile(await (await download).path(), "utf8");
    expect(csv.trim().split("\n")).toHaveLength(1 + lines);
  }
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.locator("#informal-date").selectOption("2015-12-01");
  await expect(page.locator(".kpi").first()).not.toContainText("Um ano antes");
});
