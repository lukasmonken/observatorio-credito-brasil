import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const base = JSON.parse(await readFile(new URL("../../data/extensions/bank_fees.json", import.meta.url), "utf8"));

test("Tarifas comparam dois bancos, listam um serviço e geram o arquivo", async ({ page }) => {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("#ifdata?v=1&ifdata-view=fees&fees-bank=00360305&fees-other=60701190&fees-service=1210");
  const main = page.locator("main"), tables = main.locator(".jobs-table"), banks = base.fees["1210"].filter(r => base.banks[r[0]][1] === "bank");
  await expect(tables.first().locator("thead")).toContainText("ITAÚ UNIBANCO");
  await expect(tables.nth(1).locator("tbody tr")).toHaveCount(Math.min(100, banks.length));
  await expect(main.locator(".kpi .value").last()).toHaveText(String(banks.filter(r => r[1] === 0).length));
  await page.locator("#fees-kind").selectOption("finance");
  await page.locator("#fees-service").selectOption("1101");
  await expect(tables.nth(1).locator("tbody tr").first()).toBeVisible();
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar todas as tarifas · CSV" }).click();
  expect((await readFile(await (await file).path(), "utf8")).trim().split("\n")).toHaveLength(1 + Object.values(base.fees).reduce((n, rows) => n + rows.length, 0));
  expect(await main.innerText()).not.toMatch(/\b(null|undefined|NaN)\b/);
  await page.setViewportSize({ width: 360, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
