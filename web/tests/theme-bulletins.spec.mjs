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
    await expect(page.locator("#" + field + " option")).toHaveCount(12);
    const months = await page.locator("#" + field + " option").evaluateAll(list => list.map(o => o.value));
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

test("A aba aberta fica à vista em tela média, e o aviso de carga mantém a sigla", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto("#bulletin");
  const tabs = page.locator(".panel-views"), current = tabs.locator("[aria-current]");
  let release, seen = 0;
  const wait = new Promise(resolve => { release = resolve; });
  await page.route(/extension-[a-f0-9]{16}\.json$/, async route => { await wait; await route.continue(); });
  await tabs.getByRole("link", { name: "PIB e atividade" }).click();
  await expect(page.locator("main")).toContainText("Carregando PIB e atividade…");
  release();
  for (const name of await tabs.getByRole("link").allTextContents()) {
    await tabs.getByRole("link", { name, exact: true }).click();
    await expect(current).toHaveText(name);
    // Conta de novo depois de a tela do tema carregar, que redesenha a faixa.
    await expect(page.getByRole("link", { name: "Baixar boletim · PDF" })).toBeVisible();
    expect(await current.evaluate(a => { const box = a.getBoundingClientRect(), strip = a.parentElement.getBoundingClientRect(); return box.left >= strip.left - 1 && box.right <= strip.right + 1 && scrollY === 0; }), name).toBe(true);
    seen++;
  }
  expect(seen).toBe(7);
});

test("No celular, os quadros do resumo não partem palavras do cabeçalho nem números", async ({ page }) => {
  for (const width of [360, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("#bulletin");
    await page.getByText("Ver todos os números").click();
    await expect(page.locator(".bulletin-summary")).toHaveCount(8);
    // Letras vizinhas em linhas diferentes, fora do hífen previsto. Só o nome do indicador pode se partir, para o número caber.
    expect(await page.locator(".bulletin-summary :is(th, td):not(:first-child)").evaluateAll(cells => cells.filter(c => {
      const node = document.createTreeWalker(c, NodeFilter.SHOW_TEXT).nextNode(), text = node.data;
      const top = i => { const range = document.createRange(); range.setStart(node, i); range.setEnd(node, i + 1); return [...range.getClientRects()].at(-1).top; };
      return [...text].some((ch, i) => i && /[\p{L}\d,%]/u.test(ch) && /[\p{L}\d,]/u.test(text[i - 1]) && top(i) > top(i - 1) + 4);
    }).map(c => c.textContent)), String(width)).toEqual([]);
  }
});
