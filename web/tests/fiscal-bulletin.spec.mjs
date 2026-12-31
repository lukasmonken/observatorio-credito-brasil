import { test, expect } from "@playwright/test";

test("Boletim de contas públicas troca de edição, tem quatro páginas e cabe no celular", async ({ page }) => {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("#bulletin");
  await page.locator("main").getByRole("link", { name: "Contas públicas", exact: true }).click();
  const link = page.getByRole("link", { name: "Baixar boletim · PDF" });
  await expect(page.locator(".bulletin-facts li")).toHaveCount(5);
  await expect(page.locator("#bulletin-fiscal option")).toHaveCount(12);
  const months = await page.locator("#bulletin-fiscal option").evaluateAll(list => list.map(o => o.value));
  for (const month of months) {
    const response = await page.request.get("boletim/contas-publicas-" + month.slice(0, 7) + ".pdf");
    expect(response.status(), month).toBe(200);
    expect((await response.body()).toString("latin1")).toMatch(/\/Type \/Pages\s*\/Count 4\b/);
  }
  await page.locator("#bulletin-fiscal").selectOption(months[3]);
  await expect(link).toHaveAttribute("href", "./boletim/contas-publicas-" + months[3].slice(0, 7) + ".pdf");
  // Nenhum número pode quebrar em duas linhas nem encostar na borda da coluna, em nenhuma edição.
  for (const width of [360, 320]) {
    await page.setViewportSize({ width, height: 800 });
    for (const month of [...months].reverse()) {
      await page.locator("#bulletin-fiscal").selectOption(month);
      await expect(link).toHaveAttribute("href", "./boletim/contas-publicas-" + month.slice(0, 7) + ".pdf");
      await page.getByText("Ver todos os números").click();
      await expect(page.locator(".bulletin-group")).toHaveCount(6);
      expect(await page.locator(".bulletin-group td:not(:first-child)").evaluateAll(cells => cells.filter(c => {
        const range = document.createRange(), style = getComputedStyle(c); range.selectNodeContents(c);
        const lines = range.getClientRects(), room = c.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        return lines.length > 1 || lines[0].width > room;
      }).map(c => c.textContent)), width + " · " + month).toEqual([]);
    }
  }
  await page.getByRole("link", { name: "Abrir as contas em detalhe" }).click();
  await expect(page.locator("#accounts-date")).toHaveValue(months[0]);
  expect(errors).toEqual([]);
});
