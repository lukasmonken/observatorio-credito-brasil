import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test("Visão geral mostra anos sem sobreposição e inadimplência desde zero em " + width + " px", async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("#overview");
    await expect(page.locator(".overview-chart .chart-export")).toHaveCount(2);
    for (const code of ["20539", "21084"]) {
      const plot = page.locator(`.overview-chart[data-series="${code}"] .js-plotly-plot`);
      const ticks = await plot.locator(".xtick text").evaluateAll(nodes => nodes.map(node => ({
        text: node.textContent, left: node.getBoundingClientRect().left, right: node.getBoundingClientRect().right,
      })));
      expect(ticks.length).toBeGreaterThanOrEqual(2);
      for (const [i, tick] of ticks.entries()) {
        expect(tick.text).toMatch(/^\d{4}$/);
        expect(tick.left).toBeGreaterThan(i ? ticks[i - 1].right : 0);
        expect(tick.right).toBeLessThanOrEqual(width);
      }
      const info = await plot.evaluate(({ data, layout }) => ({
        min: layout.yaxis.range[0],
        bands: layout.shapes.filter(s => s.type === "rect"),
        breaks: layout.shapes.filter(s => s.type === "line").map(s => s.x0),
        marker: data[0].customdata[data[0].x.indexOf("2025-01-01")],
        hover: data[0].hovertemplate,
      }));
      expect(info.bands.length).toBeGreaterThan(0);
      expect(info.bands.every(s => s.layer === "below" && s.yref === "paper" && s.x0 < s.x1)).toBe(true);
      expect(info.hover).toContain("}%<extra>");
      if (code === "21084") {
        expect(info.min).toBe(0);
        expect(info.breaks).toEqual(["2025-01-01"]);
        expect(info.marker).toMatch(/contábil/i);
      } else {
        expect(info.min).toBeLessThan(0);
        expect(info.breaks).toEqual([]);
        expect(info.marker).toBe("01/2025");
      }
    }
  });
}

test("Explorador retira a quebra quando todo o período segue a mesma regra", async ({ page }) => {
  await page.goto("#explorer?v=1&explorer-code=21084&explorerstart=2024-09-01&explorerend=2025-04-01");
  const markerDates = () => page.locator("main .js-plotly-plot").evaluate(node =>
    node.layout.shapes.filter(s => s.type === "line").map(s => s.x0));
  await expect(page.locator("main .chart-export")).toBeAttached();
  expect(await markerDates()).toEqual(["2025-01-01"]);
  await page.locator("#explorerstart").selectOption("2025-02-01");
  await expect(page.locator("main .chart-export")).toBeAttached();
  expect(await markerDates()).toEqual([]);
  await expect(page.locator("main .methodology-break")).toHaveCount(0);
});

test("Imagem da inadimplência explica faixas, mudança contábil e percentuais", async ({ page }) => {
  await page.goto("#overview");
  const panel = page.locator('.overview-chart[data-series="21084"] .chart-export');
  await panel.getByRole("button", { name: "Baixar gráfico" }).click();
  await panel.locator('[data-export-field="format"]').selectOption("svg");
  await panel.locator('[data-export-field="theme"]').selectOption("dark");
  await expect(panel.locator(".export-dialog")).toHaveAttribute("aria-busy", "false", { timeout: 30000 });
  const preview = panel.locator(".export-preview");
  await expect(preview).toBeVisible();
  const svg = await preview.evaluate(img => {
    const doc = new DOMParser().parseFromString(decodeURIComponent(img.src.split(",").slice(1).join(",")), "image/svg+xml");
    return {
      footer: doc.querySelector(".annotation text").textContent,
      labels: [...doc.querySelectorAll(".textpoint text")].map(t => t.textContent).filter(Boolean),
      dashed: [...doc.querySelectorAll(".shapelayer path")].some(p => p.style.strokeDasharray),
    };
  });
  expect(svg.footer).toContain("CODACE/FGV");
  expect(svg.footer).toMatch(/contábil/i);
  expect(svg.labels).toHaveLength(1);
  expect(svg.labels[0]).toMatch(/\d%$/);
  expect(svg.dashed).toBe(true);
});
