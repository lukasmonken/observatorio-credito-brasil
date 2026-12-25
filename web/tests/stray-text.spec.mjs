import { test, expect } from "@playwright/test";

// Um valor ausente passado direto a `append` vira a palavra "null" na tela.
const stray = page => page.locator("main").evaluate(main => [...main.childNodes]
  .filter(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim()).map(n => n.textContent.trim()));

// A troca de página ocorre logo depois da mudança do endereço.
async function open(page, hash) {
  await page.goto(hash);
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect(page.locator("main").getByText(/^Carregando /)).toHaveCount(0);
  await expect(page.locator("main > *").first()).toBeAttached();
}

test("Nenhuma aba mostra texto solto", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("#overview");
  const routes = await page.locator("nav a[href^='#']").evaluateAll(nodes => [...new Set(nodes.map(a => a.hash))]);
  const views = new Set(routes);
  for (const route of routes) {
    await open(page, route);
    for (const hash of await page.locator(".panel-views a").evaluateAll(nodes => nodes.map(a => a.hash))) views.add(hash);
  }
  expect(views.size).toBeGreaterThan(30);
  const found = [];
  for (const view of views) {
    await open(page, view);
    for (const text of await stray(page)) found.push(view + " · " + text);
  }
  expect(found).toEqual([]);
});
