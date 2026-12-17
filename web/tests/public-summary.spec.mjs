import { test, expect } from "@playwright/test";

test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });

test("O resumo sem JavaScript corresponde ao Panorama interativo", async ({ page, browser }) => {
  await page.goto("./");
  await expect(page.getByRole("main", { name: "Panorama Brasil" })).toBeVisible();
  await expect(page.locator("main #page-heading")).toHaveText("Panorama Brasil");
  await expect(page.locator("#theme-toggle")).toBeHidden();
  await expect(page.locator("nav:empty")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const summary = page.locator("#public-summary");
  const cards = summary.locator(".kpi");
  await expect(cards).toHaveCount(6);
  for (const card of await cards.all()) {
    await expect(card.locator(".panorama-source")).toBeVisible();
    await expect(card.locator('a[href^="https://"]')).toBeVisible();
  }
  const date = await summary.locator("time[datetime]").first().getAttribute("datetime");
  expect(date).toMatch(/^\d{4}-\d{2}-\d{2}/);
  const interactive = await browser.newPage({ javaScriptEnabled: true });
  try {
    await interactive.goto(page.url());
    await expect(interactive.locator("#panorama-code")).toBeVisible();
    await expect(interactive.locator("#public-summary")).toHaveCount(0);
    await expect(interactive.locator("#metadata")).toContainText(date.slice(0, 10).split("-").reverse().join("/"));
    const liveCards = interactive.locator(".panorama-kpis .kpi");
    await expect(liveCards).toHaveCount(6);
    for (const field of [".label", ".value", "small"])
      await expect(cards.locator(field)).toHaveText(await liveCards.locator(field).allTextContents());
  } finally {
    await interactive.close();
  }
});

test("O HTML inicial traz a prévia de compartilhamento", async ({ page }) => {
  await page.goto("./");
  const og = key => page.locator(`meta[property="og:${key}"]`);
  for (const key of ["title", "description"]) await expect(og(key)).toHaveAttribute("content", /\S/);
  const site = "https://lukasmonken.github.io/observatorio-credito-brasil/";
  await expect(og("url")).toHaveAttribute("content", site);
  await expect(og("image")).toHaveAttribute("content", site + "panorama.png");
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
  await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute("content", site + "panorama.png");
  const response = await page.request.get(new URL("panorama.png", page.url()).href);
  expect(response.ok()).toBe(true);
  const png = await response.body();
  expect(png.readUInt32BE(0)).toBe(0x89504e47);
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});
