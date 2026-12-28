import { test, expect } from "@playwright/test";

test("Menu tem uma única Visão geral e revela a seção da página aberta", async ({ page }) => {
  await page.goto("./");
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  const section = nav.getByRole("button", { name: "Sobre", exact: true });
  const current = nav.locator('[aria-current="page"]');
  await expect(current).toHaveAccessibleName("Visão geral");
  await expect(current).toHaveAttribute("href", "#overview");
  await expect(nav.locator('a[href^="#overview"]')).toHaveCount(1);
  await expect(nav.locator('a[href^="#panorama"]')).toHaveCount(0);
  await expect(section).toHaveAttribute("aria-expanded", "false");
  await expect(nav.locator("#nav-edition")).toBeHidden();
  await expect(page.locator("#sidebar-meta time")).toHaveText(/\d{2}\/\d{2}\/\d{4}/);
  const details = page.locator("main .technical-details");
  await page.locator("main").getByRole("link", { name: "Detalhes técnicos" }).click();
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

const sections = {
  "Economia": ["inflation", "activity", "labor", "external", "fiscal", "calendar"],
  "Crédito": ["credit", "composition", "family", "ifdata"],
  "Análises": ["comparison", "explorer", "relations", "calculators", "bulletin"],
  "Sobre": ["quality", "dictionary", "revisions"],
};
test("Cada rota abre e marca a sua seção do menu", async ({ page }) => {
  await page.goto("./");
  const nav = page.locator("nav#nav");
  await expect(page.locator("#panorama-code")).toBeVisible();
  // A Visão geral não tem segunda linha.
  await expect(nav.locator(".nav-links:visible")).toHaveCount(0);
  for (const [name, routes] of Object.entries(sections)) for (const route of routes) {
    await page.goto("#" + route);
    await expect(nav.locator('[aria-current="page"]')).toHaveAttribute("data-page", route);
    await expect(nav.locator('[aria-expanded="true"]')).toHaveText(name);
    expect(await nav.locator(".nav-links:visible a").evaluateAll(nodes => nodes.map(a => a.dataset.page))).toEqual(routes);
    await expect(page.locator("main h2").first()).toHaveText(await nav.locator('[aria-current="page"]').textContent());
  }
});

for (const width of [390, 320]) test("Os cinco itens do menu cabem sem rolar em " + width + " px", async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  await page.goto("#quality");
  const nav = page.locator("nav#nav");
  await expect(nav.locator("#nav-edition")).toContainText("Versão");
  const items = nav.locator(":scope > a, .nav-section");
  await expect(items).toHaveText(["Visão geral", "Economia", "Crédito", "Análises", "Sobre"]);
  for (const item of await items.all()) await expect(item).toBeInViewport({ ratio: 1 });
  expect(await nav.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
});

test("O menu funciona só com o teclado", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator("#panorama-code")).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  const focused = () => page.evaluate(() => document.activeElement.textContent);
  await nav.getByRole("link", { name: "Visão geral" }).focus();
  await page.keyboard.press("Tab");
  expect(await focused()).toBe("Economia");
  await page.keyboard.press("Tab");
  expect(await focused()).toBe("Crédito");
  await page.keyboard.press("Enter");
  await expect(nav.getByRole("button", { name: "Crédito" })).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  expect(await focused()).toBe("Composição do crédito");
  await page.keyboard.press("Enter");
  await expect(page.locator('main[data-page="composition"]')).toBeFocused();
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
