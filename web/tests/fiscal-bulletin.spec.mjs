import { test, expect } from "@playwright/test";

test("Boletim de contas públicas troca de edição, tem quatro páginas e cabe no celular", async ({ page }) => {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("#bulletin");
  await page.locator("main").getByRole("link", { name: "Contas públicas", exact: true }).click();
  const link = page.getByRole("link", { name: "Baixar boletim · PDF" });
  await expect(page.locator(".bulletin-facts li")).toHaveCount(5);
  const months = await page.locator("#bulletin-fiscal option").evaluateAll(list => list.map(o => o.value));
  expect(months).toHaveLength(12);
  for (const month of months) {
    const response = await page.request.get("boletim/contas-publicas-" + month.slice(0, 7) + ".pdf");
    expect(response.status(), month).toBe(200);
    expect((await response.body()).toString("latin1")).toMatch(/\/Type \/Pages\s*\/Count 4\b/);
  }
  await page.locator("#bulletin-fiscal").selectOption(months[3]);
  await expect(link).toHaveAttribute("href", "./boletim/contas-publicas-" + months[3].slice(0, 7) + ".pdf");
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByText("Ver todos os números").click();
  await expect(page.locator(".bulletin-group")).toHaveCount(6);
  // Nenhum número pode quebrar em duas linhas nem passar da coluna.
  expect(await page.locator(".bulletin-group td.numeric, .bulletin-group td.short:not(:first-child)").evaluateAll(cells => cells.filter(c => {
    const range = document.createRange(); range.selectNodeContents(c);
    return range.getClientRects().length > 1 || c.scrollWidth > c.clientWidth + 1;
  }).map(c => c.textContent))).toEqual([]);
  await page.getByRole("link", { name: "Abrir as contas em detalhe" }).click();
  await expect(page.locator("#accounts-date")).toHaveValue(months[3]);
  expect(errors).toEqual([]);
});
