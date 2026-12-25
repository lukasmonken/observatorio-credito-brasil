import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const open = async (page, day, query = "") => {
  await page.clock.setFixedTime(new Date(day + "T12:00:00Z"));
  await page.goto("#labor?v=1&labor-view=work" + query);
};

test("Compara CLT e PJ com as regras de 2026", async ({ page }) => {
  await open(page, "2026-12-26", "&work-salary=1.500%2C00&work-value=2.000%2C00");
  const main = page.locator("main"), value = main.locator(".kpi .value");
  await expect(value).toHaveText(["R$ 1.674,53", "R$ 1.747,28", "R$ 1.920,63"]);
  await expect(main).toContainText("menor que o mínimo de R$ 1.621,00");
  await page.locator("#work-benefits").fill("400");
  await expect(main).toContainText("O CLT deixa R$ 327,25 a mais");
  await page.locator("#work-tenure").selectOption("5");
  await expect(main).toContainText("Aviso prévio de 45 dias");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar simulação · CSV" }).click();
  expect(await readFile(await (await download).path(), "utf8")).toContain("FGTS");
});

test("Vira o ano sozinha e avisa o que falta", async ({ page }) => {
  await open(page, "2027-01-02", "&work-value=9.500%2C00");
  const main = page.locator("main");
  await expect(main.locator(".kpi").first()).toBeVisible();
  await expect(main).not.toContainText("passa do limite do MEI");
  // Um ano distante: os dados reais não chegam lá, então o teste não depende da coleta.
  await open(page, "2060-02-02");
  await page.reload();
  await expect(main).toContainText("valores do ano anterior de salário mínimo, INSS e seguro-desemprego");
  await expect(main).toContainText("foram conferidas até");
});

test("Limite do MEI, Simples, erros e celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await open(page, "2026-12-26", "&work-value=10.000%2C00");
  const main = page.locator("main");
  await expect(main).toContainText("passa do limite do MEI, de R$ 81.000");
  await page.locator("#work-type").selectOption("three");
  await expect(main.locator(".kpi .value").nth(1)).toHaveText("R$ 8.134,33");
  await expect(main).not.toContainText("passa do limite do MEI");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.locator("#work-salary").fill("60.000,00");
  await expect(main).toContainText("até R$ 50.000,00 por mês");
  await page.locator("#work-salary").fill("abc");
  await expect(main).toContainText("Informe valores em reais");
});
