import { expect, test } from "@playwright/test";

const top = (page, id) => page.locator("#" + id).evaluate(n => Math.round(n.getBoundingClientRect().top));
const center = (page, id) => page.locator("#" + id).evaluate(n => n.scrollIntoView({ block: "center" }));

for (const [width, name] of [[1200, "computador"], [375, "celular"]]) {
  test("Calendário só de anos abre ao lado do campo e não rola a página · " + name, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const [hash, id] of [["inflation?v=1&inflation-view=income", "income-from-button"], ["inflation?v=1&inflation-view=income", "income-until-button"],
      ["comparison?v=1&comparison-view=gdp", "gdp-year-button"], ["comparison?v=1&comparison-view=world", "world-date-button"]]) {
      await page.goto("#" + hash);
      const button = page.locator("#" + id), popup = page.locator(".month-popup");
      await expect(button).toBeVisible();
      await expect(page.locator("main .js-plotly-plot").first()).toBeVisible();
      await center(page, id);
      const before = await top(page, id);
      await button.click();
      await expect(popup).toBeInViewport({ ratio: 1 });
      expect(Math.abs(await top(page, id) - before), id + " ao abrir").toBeLessThanOrEqual(1);
      // O ano escolhido aparece dentro do quadro, mesmo quando a lista é longa.
      await expect(popup.locator('.month-cell[aria-pressed="true"]')).toBeInViewport({ ratio: 1 });
      await popup.locator('.month-cell[aria-pressed="false"]:not(:disabled)').first().click();
      await expect(popup).toHaveCount(0);
      await page.waitForTimeout(400);
      expect(Math.abs(await top(page, id) - before), id + " ao escolher").toBeLessThanOrEqual(1);
    }
  });
}

test("Trocar o filtro abaixo de um gráfico mantém o campo no lugar", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("#activity?v=1&activity-view=pix");
  await expect(page.locator("main .js-plotly-plot")).toHaveCount(2);
  await center(page, "pix-local");
  const before = await top(page, "pix-local");
  await page.locator("#pix-local").focus();
  await page.locator("#pix-local").selectOption("average");
  await expect(page.locator("main .js-plotly-plot")).toHaveCount(2);
  await page.waitForTimeout(400);
  expect(Math.abs(await top(page, "pix-local") - before)).toBeLessThanOrEqual(2);
});
