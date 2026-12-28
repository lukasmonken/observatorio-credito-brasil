import { expect, test } from "@playwright/test";

const values = page => page.locator("main .kpi .value");

test("Salário mínimo mostra ganho real, reajustes e troca o índice", async ({ page }) => {
  await page.goto("#labor?v=1&labor-view=wage&wagestart=2025-01-01&wageend=2026-01-01");
  await expect(values(page)).toHaveText(["R$ 1.621,00", "+2,78%", "R$ 1.577,17"]);
  await expect(page.locator("main .jobs-table tbody tr").first()).toContainText("+6,79");
  await page.locator("#wage-index").selectOption("1635");
  await expect(page.getByText("Ganho sobre os alimentos")).toBeVisible();
  await page.goto("#labor?v=1&labor-view=wage&wagestart=2026-01-01&wageend=2025-01-01");
  await expect(page.getByText("Escolha o mês inicial antes do final.")).toBeVisible();
  await page.goto("#labor?v=1&labor-view=wage");
  await expect(page.getByText(/^Ver todos os \d+ reajustes$/)).toBeVisible();
  await expect(page.locator("#wagestart")).toHaveValue("2000-01-01");
});

test("Salário mínimo pode ser incorporado com o mesmo índice", async ({ page }) => {
  for (const index of ["188", "1635"]) {
    await page.goto("embed.html#labor?v=1&labor-view=wage&wage-index=" + index);
    await expect(page.locator(".js-plotly-plot")).toBeVisible();
    await page.goto("about:blank");
  }
});

test("O que mais subiu lista altas e quedas e acha um item", async ({ page }) => {
  await page.goto("#inflation");
  await page.getByRole("link", { name: "O que mais subiu" }).click();
  const tables = page.locator(".movers table");
  await expect(tables).toHaveCount(2);
  await expect(tables.first().locator("tbody tr")).toHaveCount(10);
  await page.locator("#movers-metric").selectOption("ytd");
  await expect(page.getByRole("heading", { name: /^Maiores altas no ano/ })).toBeVisible();
  await page.locator("#movers-scope").selectOption("all");
  const field = page.locator("#movers-item");
  await field.pressSequentially("gasol");
  await expect(field).toBeFocused();
  await expect(page.getByRole("heading", { name: "Gasolina e a inflação" })).toBeVisible();
  await expect(page.locator("main .js-plotly-plot")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Gasolina e a inflação" })).toBeVisible();
  await field.fill("xyz");
  await expect(page.getByText("Nenhum item com esse nome.")).toBeVisible();
  await page.locator("#movers-index").selectOption("7062");
  await expect(tables).toHaveCount(2);
  expect(await page.locator("main").innerText()).not.toMatch(/\b(null|undefined|NaN)\b/);
});

test("As duas telas cabem no celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const [route, ready] of [["#labor?v=1&labor-view=wage", ".jobs-table table"], ["#inflation?v=1&inflation-view=movers", ".movers table"]]) {
    await page.goto(route);
    await expect(page.locator("main " + ready).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.locator("main " + ready).evaluateAll(list => list.filter(n => n.offsetParent).map(n => n.parentElement.scrollWidth - n.parentElement.clientWidth).filter(d => d > 0))).toEqual([]);
  }
});
