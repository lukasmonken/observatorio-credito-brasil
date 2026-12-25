import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const url = "#composition?v=1&composition-view=states";
const data = JSON.parse(await readFile(new URL("../../data/extensions/credit_states.json", import.meta.url), "utf8"));
const fmt = (v, digits = 2) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
const states = data.places.filter(p => p.region);
const total = (segment, i) => states.reduce((sum, p) => sum + data.series[p.balance[segment]][i], 0);

test("Estados mostram saldo, inadimplência e variações do mês escolhido", async ({ page }) => {
  await page.goto("#credit");
  await page.getByRole("link", { name: "Crédito por estado" }).click();
  const main = page.locator("main"), rows = main.locator("table").first().locator("tbody tr");
  await expect(main.locator(".panel-views a")).toHaveText(["Saldos por segmento", "Juros e prazos por modalidade", "Crédito por estado", "Crédito por atividade"]);
  await expect(main.locator('.panel-views [aria-current="page"]')).toHaveText("Crédito por estado");
  const i = data.dates.length - 2;
  await page.locator("#states-date").selectOption(data.dates[i]);
  for (const segment of ["Total", "PF", "PJ"]) {
    await page.locator("#states-segment").selectOption(segment);
    await expect(rows).toHaveCount(27);
    const value = (p, kind, j = i) => data.series[p[kind][segment]][j];
    const top = [...states].sort((a, b) => value(b, "default") - value(a, "default") || a.name.localeCompare(b.name, "pt-BR"));
    for (const [k, p] of [[0, top[0]], [26, top[26]]]) await expect(rows.nth(k).locator("td")).toHaveText([
      p.name, fmt(value(p, "default")), fmt(value(p, "balance") / 1000, 1),
      fmt(100 * value(p, "balance") / total(segment, i), 1),
      fmt(100 * (value(p, "balance") / value(p, "balance", i - 12) - 1), 1),
      fmt(value(p, "default") - value(p, "default", i - 12)),
    ].map(text => text.replace("-", "−")).map(text => new RegExp("^" + text.replace("−", "[-−]") + "$")));
    await expect(main.locator(".kpi .value")).toHaveText([
      "R$ " + fmt(total(segment, i) / 1e6) + " tri", fmt(value(top[0], "default")) + "%", fmt(value(top[26], "default")) + "%"]);
  }
});

test("Histórico compara com o Brasil e o link e o CSV preservam a escolha", async ({ page }) => {
  await page.goto(url + "&states-segment=PF&states-place=BA");
  const bahia = data.places.find(p => p.id === "BA"), plot = page.locator("main .js-plotly-plot");
  await expect(plot).toBeVisible();
  const lines = () => plot.evaluate(n => n.data.map(d => [d.name, d.y.at(-1)]));
  const i = data.dates.length - 1;
  const mean = states.reduce((s, p) => s + data.series[p.balance.PF][i] * data.series[p.default.PF][i], 0) / total("PF", i);
  await expect.poll(async () => (await lines()).length).toBe(2);
  const [[name, value], [other, brazil]] = await lines();
  expect([name, other]).toEqual(["Bahia", "Brasil"]);
  expect(value).toBeCloseTo(data.series[bahia.default.PF][i]);
  expect(brazil).toBeCloseTo(mean);
  await page.locator("#states-metric").selectOption("balance");
  await page.reload();
  await expect(page.locator("#states-place")).toHaveValue("BA");
  await expect.poll(async () => (await lines())[0][1]).toBeCloseTo(data.series[bahia.balance.PF][i] / 1000);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar estados e regiões · CSV" }).click();
  const csv = await readFile(await (await download).path(), "utf8");
  expect(csv.trim().split("\n")).toHaveLength(1 + 32 * data.dates.length);
  expect(csv).toContain("Inadimplência em 12 meses (p.p.)");
  await page.setViewportSize({ width: 360, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("Referência sem 12 meses anteriores não inventa variação", async ({ page }) => {
  await page.goto(url + "&states-date=2012-03-01&states-metric=growth");
  await expect(page.getByText(/Sem 12 meses anteriores/)).toBeVisible();
  await expect(page.locator("main table").first().locator("tbody tr").first().locator("td").last()).toHaveText("—");
});
