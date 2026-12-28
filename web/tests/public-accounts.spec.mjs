import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { partsOf } from "../src/public-accounts.js";

const data = JSON.parse(await readFile(new URL("../../data/extensions/public_accounts.json", import.meta.url), "utf8"));
const last = data.dates.length - 1, bn = v => (v / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace("-", "−");
const values = rows => rows.map(r => bn(r.value));

test("Contas em detalhe abrem por clique, voltam e exportam", async ({ page }) => {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("#fiscal?v=1&fiscal-view=tesouro");
  await page.getByRole("link", { name: "Abrir cada conta em detalhe" }).click();
  const main = page.locator("main"), column = main.locator(".accounts-table tbody tr td:nth-child(2)");
  await expect(column).toHaveText(["1", "2", "3", "4", "5", "9", "10"].map(c => bn(partsOf(data, c, last, "rolling", true).parent.value)));
  await main.locator(".accounts-table").getByRole("link", { name: "Despesa total" }).click();
  await expect(column).toHaveText(values(partsOf(data, "4", last, "rolling", true).parts));
  await main.getByRole("link", { name: "Programas e funcionamento dos ministérios" }).click();
  await main.getByRole("link", { name: "Não obrigatórias (discricionárias)" }).click();
  await expect(column).toHaveText(values(partsOf(data, "4.4.2", last, "rolling", true).parts));
  await page.locator("#accounts-price").selectOption("nominal");
  await page.locator("#accounts-period").selectOption("month");
  await expect(column).toHaveText(values(partsOf(data, "4.4.2", last, "month", false).parts));
  await expect(main.locator(".js-plotly-plot")).toHaveCount(1);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar todas as contas do período · CSV" }).click();
  expect((await readFile(await (await download).path(), "utf8")).trim().split("\n")).toHaveLength(1 + data.accounts.length);
  await main.getByRole("group", { name: "Caminho da conta" }).getByRole("link", { name: "Visão geral" }).click();
  await expect(column).toHaveCount(7);
  await expect(page.locator("#accounts-period")).toHaveValue("month");
  expect(errors).toEqual([]);
});

test("Ano antigo mostra o que a fonte não abre, e a tela cabe no celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const [query, text] of [["accounts-open=4.4&accounts-date=2008-06-01", "Sem detalhamento na fonte"], ["accounts-open=4.1.1", "Já incluído neste valor"],
    ["accounts-open=4.4&accounts-date=2005-12-01", "A fonte não divide esta conta em partes neste período."], ["accounts-open=9", "Juros da dívida"], ["accounts-open=4.3.15.1", "Pronaf"]]) {
    await page.goto("#fiscal?v=1&fiscal-view=contas&" + query);
    await expect(page.locator("main").getByText(text, { exact: false }).filter({ visible: true }).first()).toBeVisible();
    await expect(page.locator("main .js-plotly-plot")).toBeVisible();
    expect(await page.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth,
      ...[...document.querySelectorAll(".accounts-table .table-wrap")].map(t => t.scrollWidth - t.clientWidth)))).toBeLessThanOrEqual(0);
  }
});
