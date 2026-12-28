import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("#overview");
  await expect(page.locator(".overview-chart .chart-export")).toHaveCount(2);
});

test("Teclado mantém foco no CSV e não descarta o estado da página", async ({ page }) => {
  const csv = page.locator("#csv-profile");
  const history = page.locator(".chart-history").first();
  await history.locator("summary").click();
  await page.locator(".skip").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
  // O formato dos downloads fica no fim da página.
  await page.locator(".export-settings summary").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(csv).toBeFocused();
  for (const [key, value] of [["c", "analysis"], ["e", "excel"]]) {
    await page.keyboard.press(key);
    await expect(csv).toHaveValue(value);
    await expect(csv).toBeFocused();
    await expect(csv).toBeVisible();
    await expect(page.locator("#page-status")).toContainText(await csv.locator("option:checked").textContent());
    await expect(history.locator("table")).toBeVisible();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
  }
});

for (const [i, code, metric] of [[0, "20539", "real_yoy_pct"], [1, "21084", "original"]]) {
  test("Tabela acessível e Explorador preservam o gráfico " + code, async ({ page }) => {
    const box = page.locator(".overview-chart").nth(i);
    const title = await box.locator("h3").innerText();
    const plot = box.getByRole("group", { name: "Gráfico · " + title, exact: true });
    const points = await plot.evaluate(node => node.data[0].x.map((date, index) =>
      [date.slice(5, 7) + "/" + date.slice(0, 4), node.data[0].y[index]]).reverse());
    const fmt = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const [month, last] = points.find(([, value]) => value != null);
    await expect(plot).toHaveAccessibleDescription(new RegExp(month));
    await expect(box.locator(".chart-reading")).toContainText(fmt.format(last).replace("-", "\u2212") + "%"); // O texto usa o sinal de menos tipográfico.
    await box.locator(".chart-history summary").focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(box.getByRole("region")).toBeFocused();
    const table = box.getByRole("table", { name: new RegExp(code) });
    await expect(table.getByRole("columnheader")).toHaveCount(2);
    expect(await table.locator("tbody tr").evaluateAll(rows =>
      rows.map(row => [...row.cells].map(cell => cell.textContent))
    )).toEqual(points.map(([date, value]) => [date, value == null ? "Sem valor" : fmt.format(value)]));
    await page.keyboard.press("Tab");
    await expect(box.getByRole("link", { name: /Abrir no Explorador/ })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#explorer-code")).toHaveValue(code);
    await expect(page.locator("#explorer-metric")).toHaveValue(metric);
    await expect(page).toHaveTitle(/Explorador de indicadores/);
    await expect(page.locator("main table th").first()).toContainText("Código SGS");
  });
}

test("Detalhes técnicos abrem a ficha certa e preservam a navegação por teclado", async ({ page }) => {
  await expect(page.locator(".overview-changes .change-count")).toBeVisible();
  const panel = page.locator(".technical-details");
  const sections = panel.locator(".indicator-info");
  for (const code of ["433", "432", "21084", "29037", "29034"]) {
    const card = page.locator('article[aria-labelledby="indicator-' + code + '"]');
    await expect(card.getByRole("heading", { level: 3 })).toBeVisible();
    await expect(card.locator("details, p")).toHaveCount(0);
    await expect(card).not.toContainText("SGS");
    const info = sections.and(page.locator('[data-code="' + code + '"]'));
    await page.locator(".overview-details").focus();
    await page.keyboard.press("Enter");
    await expect(sections).toHaveCount(9);
    await expect(panel).toContainText("Pontos percentuais");
    await expect(info).toBeVisible();
    await expect(info).toContainText("SGS " + code);
    const link = info.getByRole("link", { name: /Ver no Dicionário/ });
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#dictionary-code")).toHaveValue(code);
    await page.goBack();
    await page.goBack();
    await expect(page.locator("main h2")).toHaveText("Visão geral");
  }
});

test("Cartões únicos exibem valor, referência e direção com defasagem nos detalhes", async ({ page }) => {
  const cards = page.locator(".overview-kpis .kpi");
  await expect(cards).toHaveCount(9);
  await expect(cards.locator("time")).toHaveCount(9);
  await expect(cards.filter({ hasText: "Meta Selic" })).toHaveCount(1);
  // A meta Selic vigente traz o dia da pesquisa Focus e fica fora da defasagem mensal.
  const stamps = await cards.locator("time").evaluateAll(nodes => nodes.map(n => n.dateTime));
  const newest = new Date(Math.max(...stamps.filter(s => s.length === 7).map(s => Date.parse(s))));
  const lags = [];
  for (const [i, stamp] of stamps.entries()) {
    const card = cards.nth(i), date = Date.parse(stamp);
    await expect(card.locator(".value")).toHaveText(/\d,\d{2}/);
    if (stamp.length === 10) {
      await expect(card.locator("#indicator-432")).toHaveCount(1);
      await expect(card.locator("time")).toHaveText("Vigente em " + stamp.split("-").reverse().join("/"));
      await expect(card.locator(".monthly-trend")).toHaveCount(0);
      lags.push(0);
      continue;
    }
    const ref = new Date(date);
    lags.push((newest.getUTCFullYear()-ref.getUTCFullYear())*12 + newest.getUTCMonth()-ref.getUTCMonth());
  }
  for (const code of [432, 21084, 29037, 29034]) {
    const trend = page.locator('article[aria-labelledby="indicator-' + code + '"] .monthly-trend');
    if (code === 432 && stamps.some(s => s.length === 10)) continue;
    await expect(trend).toContainText(/Alta|Queda|Estável/);
    if (code === 432) await expect(trend).toHaveClass(/neutral/);
  }
  await expect(page.locator(".overview-chart .methodology-break")).toHaveCount(1);
  await expect(page.locator(".methodology-break a")).toHaveAttribute("href", /bcb\.gov\.br.*rpm202509b6p\.pdf/);
  await page.locator(".overview-details").click();
  for (const [i, lag] of lags.entries()) {
    const info = page.locator(".indicator-info").nth(i);
    if (lag) await expect(info).toContainText(lag === 1 ? "1 mês antes" : lag+" meses antes");
    else await expect(info).not.toContainText("antes que a referência");
  }
});

test("Controles em português com foco e contraste nos dois temas", async ({ page }) => {
  for (const theme of ["light", "dark"]) {
    if (theme === "dark") await page.locator("#theme-toggle").click();
    const box = page.locator(".overview-chart").first();
    const buttons = box.locator(".modebar-btn");
    await expect(buttons.first()).toBeAttached();
    expect(await buttons.evaluateAll(nodes => nodes.map(n => n.getAttribute("aria-label"))))
      .toEqual(["Compartilhar gráfico no Plotly", "Selecionar área para ampliar", "Mover gráfico",
        "Ampliar", "Reduzir", "Ajustar escala", "Restaurar eixos"]);
    await box.locator(".chart-history summary").focus();
    await page.keyboard.press("Tab");
    await expect(buttons.first()).toBeFocused();
    await expect(buttons.first()).toHaveCSS("outline-width", "2px");
    const ratios = await box.evaluate(node => {
      const luminance = color => color.match(/[\d.]+/g).map(Number).slice(0, 3)
        .map(x => x / 255).map(x => x <= 0.04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)
        .reduce((total, c, i) => total + c * [.2126, .7152, .0722][i], .05);
      const bg = luminance(getComputedStyle(node).backgroundColor);
      const colors = [getComputedStyle(document.activeElement).outlineColor,
        ...[...node.querySelectorAll(".modebar-btn path")].map(icon => getComputedStyle(icon).fill)];
      return colors.map(color => {
        const text = luminance(color);
        return color.startsWith("rgba") ? 0 : Math.max(bg / text, text / bg);
      });
    });
    expect(Math.min(...ratios)).toBeGreaterThanOrEqual(3);
  }
});

test("Cartões e tabelas cabem em 320 px mesmo com espaçamento ampliado", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.addStyleTag({ content: "* { line-height:1.5!important; letter-spacing:.12em!important; word-spacing:.16em!important } p { margin-bottom:2em!important }" });
  await page.locator("details").evaluateAll(nodes => nodes.forEach(node => node.open = true));
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect(await page.locator(".kpi .label").evaluateAll(labels =>
    labels.every(label => label.scrollWidth <= label.clientWidth))).toBe(true);
});
