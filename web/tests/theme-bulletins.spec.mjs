import { test, expect } from "@playwright/test";

// Boletins por tema com a mesma tela: aba, chave da edição, arquivo, blocos de números, início do resumo e link do assunto.
const themes = [["PIB e atividade", "bulletin-activity", "atividade", 6, "O PIB", "Abrir crescimento e atividade", "#activity"],
  ["Trabalho e renda", "bulletin-labor", "trabalho", 9, "A desocupação", "Abrir trabalho e renda", "#labor"],
  ["Setor externo", "bulletin-external", "setor-externo", 8, "O dólar", "Abrir setor externo e câmbio", "#external"],
  ["Juros e crédito", "bulletin-credit", "credito", 15, "Os juros", "Abrir juros e crédito", "#credit"]];
for (const [tab, field, prefix, groups, fact, topic, target] of themes)
  test(`Boletim de ${tab} troca de edição, tem quatro páginas e cabe no celular`, async ({ page }) => {
    test.setTimeout(60000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto("#bulletin");
    await page.locator("main").getByRole("link", { name: tab, exact: true }).click();
    const link = page.getByRole("link", { name: "Baixar boletim · PDF" });
    await expect(page.locator(".bulletin-facts li").first()).toContainText(fact);
    const months = await page.locator("#" + field + " option").evaluateAll(list => list.map(o => o.value));
    expect(months).toHaveLength(12);
    for (const month of months) {
      const response = await page.request.get(`boletim/${prefix}-${month.slice(0, 7)}.pdf`);
      expect(response.status(), month).toBe(200);
      expect((await response.body()).toString("latin1")).toMatch(/\/Type \/Pages\s*\/Count 4\b/);
    }
    // Nenhum número pode quebrar em duas linhas nem encostar na borda da coluna, em nenhuma edição.
    for (const width of [360, 320]) {
      await page.setViewportSize({ width, height: 800 });
      for (const month of [...months].reverse()) {
        await page.locator("#" + field).selectOption(month);
        await expect(link).toHaveAttribute("href", `./boletim/${prefix}-${month.slice(0, 7)}.pdf`);
        await page.getByText("Ver todos os números").click();
        await expect(page.locator(".bulletin-group")).toHaveCount(groups);
        expect(await page.locator(".bulletin-group td:not(:first-child)").evaluateAll(cells => cells.filter(c => {
          const range = document.createRange(), style = getComputedStyle(c); range.selectNodeContents(c);
          const lines = range.getClientRects(), room = c.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          return lines.length > 1 || lines[0].width > room - 1;
        }).map(c => c.textContent)), width + " · " + month).toEqual([]);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await page.getByRole("link", { name: topic }).click();
    await expect(page).toHaveURL(new RegExp(target));
    expect(errors).toEqual([]);
  });
