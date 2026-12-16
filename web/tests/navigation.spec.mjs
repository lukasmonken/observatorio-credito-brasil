import { test, expect } from "@playwright/test";

test("Menu distingue os dois resumos e revela a seção da página aberta", async ({ page }) => {
  await page.goto("#overview");
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  const section = nav.getByRole("button", { name: "Sobre os dados" });
  const current = nav.locator('[aria-current="page"]');
  await expect(current).toHaveAccessibleName("Visão geral");
  await expect(current).toHaveAccessibleDescription("Crédito e famílias");
  await expect(nav.getByRole("link", { name: "Panorama Brasil", exact: true }))
    .toHaveAccessibleDescription("Economia em resumo");
  await expect(section).toHaveAttribute("aria-expanded", "false");
  await expect(nav.locator("#nav-edition")).toBeHidden();
  await expect(page.locator("#sidebar-meta time")).toHaveText(/\d{2}\/\d{2}\/\d{4}/);
  await page.locator(".overview-kpis .indicator-help summary").first().click();
  await page.locator(".overview-kpis .indicator-help a").first().click();
  await expect(section).toHaveAttribute("aria-expanded", "true");
  await expect(current).toHaveAccessibleName("Dicionário e metodologia");
  await expect(current).toBeVisible();
  await expect(nav.locator("#nav-edition")).toContainText(/Versão [a-f0-9]{8}/);
  await section.focus();
  await page.keyboard.press("Space");
  await expect(current).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(current).toBeVisible();
});
