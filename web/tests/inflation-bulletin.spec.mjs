import { test, expect } from "@playwright/test";

test("Boletim de inflação troca de edição, tem quatro páginas e cabe no celular", async ({ page }) => {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("#bulletin");
  await page.locator("main").getByRole("link", { name: "Inflação", exact: true }).click();
  const link = page.getByRole("link", { name: "Baixar boletim · PDF" });
  await expect(page.locator(".bulletin-facts li").first()).toContainText("O IPCA");
  await expect(page.locator("#bulletin-inflation option")).toHaveCount(12);
  const months = await page.locator("#bulletin-inflation option").evaluateAll(list => list.map(o => o.value));
  for (const month of months) {
    const response = await page.request.get("boletim/inflacao-" + month.slice(0, 7) + ".pdf");
    expect(response.status(), month).toBe(200);
    expect((await response.body()).toString("latin1")).toMatch(/\/Type \/Pages\s*\/Count 4\b/);
  }
  // Nenhum número pode quebrar em duas linhas nem encostar na borda da coluna, em nenhuma edição.
  for (const width of [360, 320]) {
    await page.setViewportSize({ width, height: 800 });
    for (const month of [...months].reverse()) {
      await page.locator("#bulletin-inflation").selectOption(month);
      await expect(link).toHaveAttribute("href", "./boletim/inflacao-" + month.slice(0, 7) + ".pdf");
      await page.getByText("Ver todos os números").click();
      await expect(page.locator(".bulletin-group")).toHaveCount(10);
      expect(await page.locator(".bulletin-group td:not(:first-child)").evaluateAll(cells => cells.filter(c => {
        const range = document.createRange(), style = getComputedStyle(c); range.selectNodeContents(c);
        const lines = range.getClientRects(), room = c.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        return lines.length > 1 || lines[0].width > room - 1;
      }).map(c => c.textContent)), width + " · " + month).toEqual([]);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.getByRole("link", { name: "Ver o que mais subiu" }).click();
  await expect(page.locator("#movers-scope")).toBeAttached();
  expect(errors).toEqual([]);
});

test("Boletim de inflação avisa quando a base não carrega e tenta de novo", async ({ page }) => {
  let fail = true;
  await page.route(/\/inflation-[a-f0-9]{16}\.json$/, route => fail ? route.abort() : route.continue());
  await page.goto("#bulletin?v=1&bulletin-view=inflacao");
  await expect(page.locator("main").getByRole("alert")).toContainText("Não foi possível carregar o boletim de inflação", { timeout: 10000 });
  fail = false;
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(page.locator(".bulletin-facts li").first()).toBeVisible();
});
