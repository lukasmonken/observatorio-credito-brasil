import { test, expect } from "@playwright/test";

const traces = page => page.locator(".js-plotly-plot").evaluate(n => n.data.map(t => ({ name: t.name, x: [...t.x], y: [...t.y] })));
const trim = list => list.map(({ name, x, y }) => {
  const keep = y.map((v, i) => i).filter(i => Number.isFinite(y[i]));
  return { name, x: keep.map(i => x[i]), y: keep.map(i => Math.round(y[i] * 1e8) / 1e8) };
});

test("Gráfico incorporado repete os valores da tela em cada tipo de página", async ({ page, context }) => {
  const embed = await context.newPage();
  for (const hash of ["inflation", "comparison", "explorer?v=1&explorer-code=20539&explorer-metric=real&explorerstart=2015-03-01&explorerend=2019-12-01",
    "explorer?v=1&explorer-code=20539&explorer-metric=base100&explorerstart=2016-05-01", "labor", "fiscal", "explorer?v=1&explorer-code=29034"]) {
    await page.goto("#" + hash);
    await page.reload();
    const box = page.locator(".chart-wrap", { has: page.getByRole("button", { name: "Incorporar" }) }).first();
    await box.getByRole("button", { name: "Incorporar" }).click();
    const code = await page.locator("#embed-code").inputValue();
    const src = code.match(/src="([^"]+)"/)[1].replaceAll("&amp;", "&");
    await embed.goto(src);
    await expect(embed.locator(".js-plotly-plot")).toBeVisible();
    const shown = trim(await box.locator(".js-plotly-plot").evaluate(n => n.data.map(t => ({ name: t.name, x: [...t.x], y: [...t.y] }))));
    expect(trim(await traces(embed)), hash).toEqual(shown);
    expect(await embed.getByRole("heading").textContent(), hash).toBe(code.match(/title="([^"]+)"/)[1]);
  }
});

test("Janela oferece período móvel, fundo e cópia do código", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("#explorer?v=1&explorer-code=433&explorer-metric=inflation12&explorerstart=2015-03-01&explorerend=2019-12-01");
  await page.getByRole("button", { name: "Incorporar" }).click();
  const dialog = page.getByRole("dialog", { name: "Incorporar gráfico" }), code = page.locator("#embed-code");
  await expect(code).toHaveValue(/inicio=2015-03&amp;fim=2019-12/);
  await expect(dialog.getByText("o gráfico não avança")).toBeVisible();
  await dialog.getByLabel("Período").selectOption("5");
  await dialog.getByLabel("Fundo").selectOption("dark");
  await expect(code).toHaveValue(/anos=5&amp;tema=escuro/);
  await expect(dialog.getByText("O gráfico recebe os dados novos sozinho.")).toBeVisible();
  await expect(page.frameLocator(".embed-frame").locator(".js-plotly-plot")).toBeVisible();
  await dialog.getByRole("button", { name: "Copiar código" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Código copiado.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await code.inputValue());
  await dialog.getByRole("button", { name: "Fechar" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Incorporar" })).toBeFocused();
});

test("Página incorporada é leve, acompanha a largura e recusa endereço inválido", async ({ page }) => {
  const requests = [];
  page.on("request", r => requests.push(new URL(r.url()).pathname));
  await page.setViewportSize({ width: 340, height: 440 });
  await page.goto("embed.html?series=21084&medida=original");
  const plot = page.locator(".js-plotly-plot");
  await expect(plot).toBeVisible();
  expect(requests.filter(p => p.endsWith(".json")).map(p => p.split("/dist/")[1])).toEqual(["embed/21084.json"]);
  await expect(page.locator("footer")).toContainText("Fonte: BCB/SGS 21084");
  await expect(page.locator("footer")).toContainText("Mudança contábil");
  await page.setViewportSize({ width: 300, height: 440 });
  await expect.poll(() => plot.evaluate(n => Math.abs(n._fullLayout.width - n.clientWidth))).toBeLessThan(2);
  expect(await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight])).toEqual([0, 0]);
  await expect(page.getByRole("link", { name: "Observatório Econômico do Brasil" })).toHaveAttribute("href", /#explorer\?.*explorer-code=21084/);
  for (const query of ["", "?series=999999", "?series=433&medida=nada", "?series=../site"]) {
    await page.goto("embed.html" + query);
    await expect(page.getByText("Não foi possível abrir este gráfico.")).toBeVisible();
  }
});
