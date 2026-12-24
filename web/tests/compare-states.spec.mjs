import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const read = async path => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const credit = await read("../../data/extensions/credit_states.json"), labor = await read("../../data/regional/desocupacao.json");
const month = q => q.slice(0, 4) + "-" + String(3 * Number(q.slice(-1))).padStart(2, "0") + "-01";
const quarters = Object.keys(labor[0].rates).filter(q => credit.dates.includes(month(q))).sort();
const last = quarters.at(-1);
const fmt = (v, d) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
const rate = (name, q) => labor.find(r => r.level !== "N2" && r.name === name).rates[q];
const place = id => credit.places.find(p => p.id === id);
const arrears = (id, q) => credit.series[place(id).default.PF][credit.dates.indexOf(month(q))];
const states = credit.places.filter(p => p.region);
const rank = (values, v) => 1 + values.filter(x => x > v).length + "º";

test("Dois estados usam o mesmo trimestre e mostram a posição entre os 27", async ({ page }) => {
  await page.goto("#comparison");
  await page.getByRole("link", { name: "Estados", exact: true }).click();
  const main = page.locator("main"), rows = main.locator(".compare-table tbody tr");
  await expect(main.locator('.panel-views [aria-current="page"]')).toHaveText("Estados");
  await expect(rows).toHaveCount(9);
  await page.locator("#compare-b").selectOption("BA");
  for (const q of [last, quarters.at(-3)]) {
    await page.locator("#compare-quarter").selectOption(q);
    const cells = i => rows.nth(i).locator("td");
    for (const [column, id] of [[1, "SP"], [2, "BA"]]) {
      const name = place(id).name, r = rate(name, q), d = arrears(id, q);
      await expect(cells(0).nth(column)).toHaveText(fmt(r, 1) + " · " + rank(states.map(s => rate(s.name, q)), r));
      await expect(cells(2).nth(column)).toHaveText(fmt(d, 2) + " · " + rank(states.map(s => arrears(s.id, q)), d));
    }
    await expect(cells(0).nth(3)).toHaveText(fmt(rate("Brasil", q), 1));
  }
  await expect(main.locator(".js-plotly-plot")).toBeVisible();
  await page.reload();
  await expect(page.locator("#compare-b")).toHaveValue("BA");
  await expect(page.locator("#compare-quarter")).toHaveValue(quarters.at(-3));
});

test("Estado repetido, CSV, celular e convivência com as outras abas", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  // Abre antes a outra tela que usa a mesma base de crédito.
  await page.goto("#composition?v=1&composition-view=states");
  await expect(page.locator("#states-segment")).toBeVisible();
  await page.goto("#comparison?v=1&comparison-view=states&compare-quarter=" + quarters[0]);
  await expect(page.locator("main .compare-table tbody tr").nth(1).locator("td").nth(1)).toHaveText("—");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar comparação dos estados · CSV" }).click();
  const csv = await readFile(await (await download).path(), "utf8");
  expect(csv.trim().split("\n")).toHaveLength(29);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.locator("#compare-b").selectOption("SP");
  await expect(page.getByText("Escolha dois estados diferentes.")).toBeVisible();
  await page.getByRole("link", { name: "Base 100" }).click();
  await expect(page.locator("#comparison-codes-toggle")).toBeVisible();
});
