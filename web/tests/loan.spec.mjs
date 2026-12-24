import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const data = JSON.parse(await readFile(new URL("../../data/extensions/bank_rates.json", import.meta.url), "utf8"));
const url = "#ifdata?v=1&ifdata-view=loan";
const fmt = v => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
const pay = (v, r, n) => r ? v * r / 100 / (1 - (1 + r / 100) ** -n) : v / n;
const product = id => data.products.find(p => p.id === id);

test("Simulação usa a taxa de cada instituição e compara a proposta", async ({ page }) => {
  await page.goto("#ifdata");
  await page.getByRole("link", { name: "Simulador de empréstimo" }).click();
  const main = page.locator("main"), rows = main.locator("table").first().locator("tbody tr");
  for (const [id, months] of [["vehicles", 48], ["payroll_inss", 84]]) {
    await page.locator("#loan-type").selectOption(id);
    await page.locator("#loan-months").selectOption(String(months));
    const all = product(id).rows;
    await expect(rows).toHaveCount(all.length);
    const code = all.at(-1)[0], rate = all.at(-1)[1];
    const row = rows.filter({ has: page.getByRole("cell", { name: data.banks[code], exact: true }) });
    await expect(row.locator("td").nth(1)).toHaveText(fmt(pay(10000, rate, months)));
    await expect(row.locator("td").nth(3)).toHaveText(fmt(pay(10000, rate, months) * months));
  }
  await page.locator("#loan-rate").pressSequentially("2,00");
  await page.locator("#loan-months").selectOption("24");
  await expect(main.locator(".kpi").first()).toContainText("Parcela da proposta");
  await expect(main.locator(".kpi .value").first()).toHaveText("R$ 528,71");
  await expect(main.getByText(new RegExp("^" + product("payroll_inss").rows.filter(r => r[1] < 2).length + " de "))).toBeVisible();
  await page.locator("#loan-bank").selectOption("own");
  await expect.poll(() => main.locator(".js-plotly-plot").evaluate(n => [n.data[0].y.length, n.data[0].y.at(-1)])).toEqual([24, 0]);
});

test("Entradas inválidas, prazos por tipo, link, CSV e celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(url + "&loan-type=capital_short&loan-value=50.000%2C00");
  const main = page.locator("main");
  await expect(page.locator("#loan-value")).toHaveValue("50.000,00");
  await expect(page.locator("#loan-months option")).toHaveText(["3 meses", "6 meses", "9 meses", "12 meses"]);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar simulação · CSV" }).click();
  const csv = await readFile(await (await download).path(), "utf8");
  expect(csv.trim().split("\n")).toHaveLength(2 + product("capital_short").rows.length);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.locator("#loan-type").selectOption("capital_long");
  await expect(page.locator("#loan-months option").first()).toHaveText("18 meses");
  await page.locator("#loan-rate").fill("80");
  await expect(main.getByText(/entre 0 e 50/)).toBeVisible();
  await page.locator("#loan-rate").fill("");
  await page.locator("#loan-value").fill("0");
  await expect(main.getByText(/Informe um valor em reais/)).toBeVisible();
  await page.getByRole("link", { name: "Juros por banco" }).click();
  await expect(page.locator("#rates-product")).toBeVisible();
});
