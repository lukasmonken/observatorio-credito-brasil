import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const data = JSON.parse(await readFile(new URL("../../data/extensions/bank_rates.json", import.meta.url), "utf8"));
const fmt = v => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
const day = v => v.split("-").reverse().join("/");
const middle = rows => {
  const v = rows.map(r => r[2]).sort((a, b) => a - b), h = v.length >> 1;
  return v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2;
};

test("Juros por banco mostram ordem, período e resumo de cada tipo", async ({ page }) => {
  await page.goto("#credit");
  await page.getByRole("link", { name: "Juros por banco" }).click();
  const main = page.locator("main");
  for (const product of data.products) {
    await page.locator("#rates-segment").selectOption(product.segment);
    await page.locator("#rates-product").selectOption(product.id);
    const rows = main.locator(".rates-table tbody tr");
    await expect(rows).toHaveCount(product.rows.length);
    await expect(main.locator("h3").first()).toContainText(product.name);
    await expect(main.locator("h3").first()).toContainText(product.frequency === "M"
      ? data.month.slice(5, 7) + "/" + data.month.slice(0, 4) : day(data.week[0]) + " a " + day(data.week[1]));
    await expect(main.locator(".kpi .value")).toHaveText(
      [product.rows[0][2], middle(product.rows), product.rows.at(-1)[2]].map(v => fmt(v) + "% a.a."));
    const [code, monthly, annual] = product.rows[0];
    await expect(rows.first().locator("td")).toHaveText([data.banks[code], fmt(annual), fmt(monthly), "1"]);
  }
});

test("Um banco aparece com a posição em cada tipo, no link e no CSV", async ({ page }) => {
  const code = "00000000";
  const found = data.products.filter(p => p.rows.some(r => r[0] === code));
  await page.goto("#ifdata?v=1&ifdata-view=rates");
  await page.locator("#rates-bank").selectOption(code);
  const rows = page.locator(".bank-summary tbody tr");
  await expect(rows).toHaveCount(found.length);
  for (const [i, product] of found.entries()) {
    const annual = product.rows.find(r => r[0] === code)[2];
    const position = 1 + product.rows.filter(r => r[2] < annual).length;
    await expect(rows.nth(i)).toContainText(`${position}ª de ${product.rows.length}`);
    await expect(rows.nth(i)).toContainText(fmt(annual));
  }
  await page.reload();
  await expect(page.locator("#rates-bank")).toHaveValue(code);
  await expect(rows).toHaveCount(found.length);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar todas as taxas · CSV" }).click();
  const csv = await readFile(await (await download).path(), "utf8");
  expect(csv.trim().split("\n")).toHaveLength(1 + data.products.reduce((sum, p) => sum + p.rows.length, 0));
  expect(csv).toContain("CNPJ (8 dígitos)");
  await page.setViewportSize({ width: 360, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
