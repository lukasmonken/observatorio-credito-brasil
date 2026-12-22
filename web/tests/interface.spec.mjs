import { test, expect } from "@playwright/test";

const luminance = color => {
  const [r, g, b] = color.match(/[\d.]+/g).slice(0, 3).map(v => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

for (const theme of ["light", "dark"]) {
  test("Contorno de foco visível nas duas linhas do menu · " + theme, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem("observatorio-theme", value), theme);
    await page.goto("#credit");
    await expect(page.locator(".js-plotly-plot").first()).toBeVisible();
    for (const [target, background] of [
      ["#nav-heading-economy", ".masthead"],
      ['nav a[data-page="credit"]', "#nav-links-credit"],
      ['nav a[data-page="family"]', "#nav-links-credit"],
    ]) {
      // Chegar pelo teclado, para valer :focus-visible.
      await page.locator(target).focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      await expect(page.locator(target)).toBeFocused();
      const outline = await page.locator(target).evaluate(node => {
        const style = getComputedStyle(node);
        return { color: style.outlineColor, width: parseFloat(style.outlineWidth), kind: style.outlineStyle };
      });
      const back = await page.locator(background).evaluate(node => getComputedStyle(node).backgroundColor);
      expect(outline.kind).toBe("solid");
      expect(outline.width).toBeGreaterThanOrEqual(2);
      expect(contrast(outline.color, back)).toBeGreaterThanOrEqual(3);
    }
  });

  test("Amostra da legenda tem a cor da linha · " + theme, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem("observatorio-theme", value), theme);
    await page.goto("#composition");
    const plot = page.locator("main .js-plotly-plot");
    await expect(plot).toBeVisible();
    const samples = await page.locator(".checks label:has(input:checked)").evaluateAll(labels => labels.map(label => [
      label.textContent.trim(), getComputedStyle(label.querySelector(".swatch")).backgroundColor,
    ]));
    const lines = await plot.evaluate(node => {
      const probe = document.body.appendChild(document.createElement("i"));
      return node.data.map(trace => {
        probe.style.color = trace.line.color;
        return [trace.name, getComputedStyle(probe).color];
      });
    });
    expect(samples.length).toBeGreaterThan(3);
    expect(samples).toEqual(lines);
  });
}

test("A impressão mantém os dados e retira menu, filtros e rodapé", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("observatorio-theme", "dark"));
  await page.goto("#fiscal");
  await expect(page.locator("main .js-plotly-plot")).toBeVisible();
  await page.emulateMedia({ media: "print" });
  for (const hidden of ["nav", ".tools", "footer", ".filters", ".chart-export", ".export-settings"])
    await expect(page.locator(hidden).first()).toBeHidden();
  await expect(page.locator(".fiscal-kpis .value").first()).toBeVisible();
  const color = selector => page.locator(selector).first().evaluate(node => getComputedStyle(node).color);
  for (const text of [".brand", "main h2", ".fiscal-kpis .value", "main .note"])
    expect(contrast(await color(text), "rgb(255, 255, 255)")).toBeGreaterThanOrEqual(4.5);
  // O gráfico inteiro cabe na folha, mesmo que ela seja mais estreita que a janela.
  await page.setViewportSize({ width: 700, height: 900 });
  await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
  const svg = page.locator("main .main-svg").first();
  await expect(svg).toHaveAttribute("viewBox", /^0 0 \d+ \d+$/);
  expect(await svg.evaluate(node => node.getBoundingClientRect().right <= innerWidth)).toBe(true);
  await page.evaluate(() => dispatchEvent(new Event("afterprint")));
  await expect(svg).not.toHaveAttribute("viewBox");
});

test("Página pedida mostra seu título enquanto a base carrega", async ({ page }) => {
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  await page.route("**/data-*.json", async route => { await wait; await route.continue(); });
  await page.goto("#fiscal");
  const main = page.locator("main");
  await expect(main.locator("h2")).toHaveText("Contas públicas");
  await expect(main).toContainText("Carregando dados…");
  await expect(page.locator(".overview-kpis")).toHaveCount(0);
  await expect(page.locator('nav [aria-current="page"]')).toHaveText("Contas públicas");
  // Voltar ao resumo antes da base mostra o conteúdo do HTML.
  await page.getByRole("link", { name: "Visão geral", exact: true }).click();
  await expect(page.locator(".overview-kpis .kpi")).toHaveCount(9);
  await page.goBack();
  await expect(main.locator("h2")).toHaveText("Contas públicas");
  release();
  await expect(page.locator(".fiscal-kpis .value").first()).toBeVisible();
  await expect(main).not.toContainText("Carregando dados…");
});
