import { test, expect } from "@playwright/test";

test("Menu tem uma única Visão geral e revela a seção da página aberta", async ({ page }) => {
  await page.goto("./");
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  const section = nav.getByRole("button", { name: "Sobre os dados" });
  const current = nav.locator('[aria-current="page"]');
  await expect(current).toHaveAccessibleName("Visão geral");
  await expect(current).toHaveAttribute("href", "#overview");
  await expect(nav.locator('a[href^="#overview"]')).toHaveCount(1);
  await expect(nav.locator('a[href^="#panorama"]')).toHaveCount(0);
  await expect(section).toHaveAttribute("aria-expanded", "false");
  await expect(nav.locator("#nav-edition")).toBeHidden();
  await expect(page.locator("#sidebar-meta time")).toHaveText(/\d{2}\/\d{2}\/\d{4}/);
  const details = page.locator("main .technical-details");
  await details.locator(":scope > summary").click();
  await details.locator('a[href^="#dictionary"]').first().click();
  await expect(section).toHaveAttribute("aria-expanded", "true");
  await expect(current).toHaveAccessibleName("Dicionário e metodologia");
  await expect(current).toBeVisible();
  await expect(nav.locator("#nav-edition")).toContainText(/Versão [a-f0-9]{8}/);
  await section.focus();
  await page.keyboard.press("Space");
  await expect(current).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(current).toBeVisible();
  await nav.getByRole("link", { name: "Visão geral", exact: true }).click();
  await expect(page.locator("main h2")).toHaveText("Visão geral");
  await expect(current).toHaveAttribute("href", "#overview");
});

test("Links antigos do panorama preservam o indicador na Visão geral", async ({ page }) => {
  await page.goto("#panorama?v=1&panorama-code=3698");
  const canonical = "#overview?v=1&panorama-code=3698";
  await expect(page.locator("main h2")).toHaveText("Visão geral");
  await expect(page.locator('nav [aria-current="page"]')).toHaveAttribute("href", canonical);
  await expect(page).toHaveURL(url => url.hash === canonical);
  await expect(page.locator("#panorama-code")).toHaveValue("3698");
  await expect(page.locator(".overview-kpis .kpi")).toHaveCount(9);
});
