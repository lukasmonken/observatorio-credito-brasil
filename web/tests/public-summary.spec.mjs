import { test, expect } from "@playwright/test";

test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });

test("O resumo sem JavaScript corresponde à Visão geral interativa", async ({ page, browser }) => {
  await page.goto("./");
  await expect(page.getByRole("main", { name: "Visão geral" })).toBeVisible();
  await expect(page.locator("main #page-heading")).toHaveText("Visão geral");
  await expect(page.locator("#theme-toggle")).toBeHidden();
  await expect(page.locator("nav:empty")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const summary = page.locator("#public-summary");
  const cards = summary.locator(".kpi");
  await expect(cards).toHaveCount(9);
  const panel = summary.locator(".technical-details");
  const links = panel.locator('a[href^="https://"]');
  await expect(links).toHaveCount(9);
  await expect(links.first()).toBeHidden();
  await panel.locator("summary").click();
  for (const source of await links.all()) {
    await expect(source).toBeVisible();
    await expect(source).toHaveText(/SGS \d+/);
  }
  const date = await summary.locator("time[datetime]").first().getAttribute("datetime");
  expect(date).toMatch(/^\d{4}-\d{2}-\d{2}/);
  const interactive = await browser.newPage({ javaScriptEnabled: true });
  try {
    await interactive.goto(page.url());
    await expect(interactive.locator("#panorama-code")).toBeVisible();
    await expect(interactive.locator("#public-summary")).toHaveCount(0);
    const liveCards = interactive.locator(".overview-kpis .kpi");
    await expect(liveCards).toHaveCount(9);
    for (const field of [".label", ".value", ".card-reference"])
      await expect(cards.locator(field)).toHaveText(await liveCards.locator(field).allTextContents());
    // Com JavaScript, as mesmas fontes ficam em Fontes e qualidade.
    await interactive.locator("main").getByRole("link", { name: "Detalhes técnicos" }).click();
    const details = interactive.locator(".technical-details");
    await expect(details).toContainText(date.slice(0, 10).split("-").reverse().join("/"));
    expect(await details.locator('.indicator-info a[href^="https://"]').evaluateAll(nodes => nodes.map(n => n.href)))
      .toEqual(await links.evaluateAll(nodes => nodes.map(n => n.href)));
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

test("Sem o arquivo do painel, um link direto ainda mostra o resumo", async ({ page }) => {
  await page.route(/\/assets\/app-.*\.js$/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.goto("#fiscal");
  await expect(page.locator("#public-summary")).toBeVisible();
});
