import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const plot = "#rolling-correlation .js-plotly-plot";
const period = "#relations?v=1&relationsstart=2021-01-01&relationsend=2022-12-01";

async function csvRows(page) {
  await page.locator(".export-settings summary").click();
  await page.locator("#csv-profile").selectOption("analysis");
  const pending = page.waitForEvent("download");
  await page.locator("#rolling-csv").click();
  const text = await readFile(await (await pending).path(), "utf8");
  const [keys, ...rows] = text.trim().split(/\r?\n/).map(line => line.slice(1, -1).split('","'));
  return rows.map(row => Object.fromEntries(keys.map((key, index) => [key, row[index]])));
}

test("Janela móvel preserva o resumo, os filtros e a dispersão em períodos curtos", async ({ page }) => {
  await page.goto(period);
  const window = page.locator("#relation-window");
  await expect(window).toHaveValue("36");
  await expect(page.locator("#correlation")).toBeVisible();
  const summary = await page.locator("#correlation").innerText();
  await window.selectOption("24");
  await expect(page.locator("#correlation")).toHaveText(summary);
  await expect(page.locator(plot)).toBeVisible();
  expect(await page.locator(plot).evaluate(p => p.data[0].x)).toEqual(["2022-12-01"]);
  expect(await page.locator("#share-url").inputValue()).toContain("relation-window=24");
  await page.reload();
  await expect(window).toHaveValue("24");
  await expect(page.locator("#relationsstart")).toHaveValue("2021-01-01");
  await expect(page.locator("#relationsend")).toHaveValue("2022-12-01");
  await page.locator("#relationsend").selectOption("2022-11-01");
  await expect(page.locator("#rolling-correlation")).toContainText("Amplie o período");
  await expect(page.locator(plot)).toHaveCount(0);
  await expect(page.locator("#rolling-csv")).toHaveCount(0);
  await expect(page.locator("main .js-plotly-plot")).toBeVisible();
  await window.selectOption("60");
  await expect(window).toHaveValue("60");
  await page.goto(period + "&relation-window=13");
  await expect(window).toHaveValue("36");
});

test("Correlação e CSV alinham as variações de X três meses antes de Y", async ({ page }) => {
  const read = async file => JSON.parse(await readFile(new URL("../generated/" + file, import.meta.url), "utf8"));
  const { rows } = await read((await read("site.json")).data);
  const series = (code, first, last) => rows
    .filter(r => r.code === code && r.date >= first && r.date <= last)
    .sort((a, b) => a.date.localeCompare(b.date));
  const x = series(432, "2020-10-01", "2022-09-01");
  const y = series(21084, "2021-01-01", "2022-12-01");
  await page.goto(period + "&relation-x=432&relation-y=21084&relation-xm=diff_pp&relation-ym=diff_pp&lag=3&relation-window=12");
  await expect(page.locator("#lag")).toHaveValue("3");
  await expect(page.locator(plot)).toBeVisible();
  const result = await page.locator(plot).evaluate(p => ({
    dates: p.data[0].x, values: p.data[0].y, range: p.layout.yaxis.range,
  }));
  expect(result.range).toEqual([-1, 1]);
  expect(result.dates).toEqual(y.slice(11).map(row => row.date));
  const csv = await csvRows(page);
  expect(csv).toHaveLength(13);
  for (const [index, row] of csv.entries()) {
    // Forma algébrica de Pearson, independente do cálculo usado pela aplicação.
    const a = x.slice(index, index + 12).map(r => r.diff_pp);
    const b = y.slice(index, index + 12).map(r => r.diff_pp);
    const sum = values => values.reduce((total, v) => total + v, 0);
    const covariance = (u, v) => sum(u.map((value, i) => value * v[i])) - sum(u) * sum(v) / 12;
    const expected = covariance(a, b) / Math.sqrt(covariance(a, a) * covariance(b, b));
    expect(result.values[index]).toBeCloseTo(expected, 9);
    expect(row).toMatchObject({
      window_start: y[index].date, window_end: y[index + 11].date,
      window_months: "12", lag_months: "3", n: "12",
    });
    expect(Number(row.r)).toBeCloseTo(expected, 9);
  }
});

test("Selic constante de agosto de 2022 a julho de 2023 deixa lacuna no gráfico e no CSV", async ({ page }) => {
  await page.goto("#relations?v=1&relationsstart=2022-07-01&relationsend=2023-08-01"
    + "&relation-x=432&relation-y=433&relation-xm=original&relation-ym=original&lag=0&relation-window=12");
  await expect(page.locator(plot)).toBeVisible();
  const trace = await page.locator(plot).evaluate(p => p.data[0]);
  expect(trace.x).toEqual(["2023-06-01", "2023-07-01", "2023-08-01"]);
  expect(trace.y).toEqual([expect.any(Number), null, expect.any(Number)]);
  expect(trace.connectgaps).toBe(false);
  const csv = await csvRows(page);
  expect(csv[1]).toMatchObject({ window_end: "2023-07-01", n: "12", r: "" });
});

test("Defasagem e indicadores são identificados na imagem da correlação móvel", async ({ page }) => {
  await page.goto(period + "&relation-window=12");
  await page.locator("#lag").press("ArrowRight");
  await expect(page.locator("#lag")).toHaveValue("7");
  const panel = page.locator("#rolling-correlation .chart-export");
  await panel.getByRole("button", { name: "Baixar gráfico" }).click();
  await panel.locator('[data-export-field="format"]').selectOption("svg");
  await expect(panel.locator(".export-dialog")).toHaveAttribute("aria-busy", "false", { timeout: 30000 });
  const image = panel.locator(".export-preview");
  await expect(image).toBeVisible();
  const svg = await image.evaluate(img =>
    new DOMParser().parseFromString(decodeURIComponent(img.src.split(",").slice(1).join(",")), "image/svg+xml")
      .documentElement.textContent);
  for (const label of ["12 meses", "Selic", "Inadimplência", "X(t−7)", "432", "21084"])
    expect(svg).toContain(label);
});

test("Trocar de série sugere a transformação adequada e respeita a escolha explícita no link", async ({ page }) => {
  await page.goto(period + "&relation-x=20539&relation-xm=original");
  const x = page.locator("#relation-x"), metric = page.locator("#relation-xm");
  await expect(metric).toHaveValue("original");
  await x.selectOption("432");
  await expect(metric).toHaveValue("diff_pp");
  await x.selectOption("20539");
  await expect(metric).toHaveValue("real_yoy_pct");
  await x.selectOption("433");
  await expect(metric).toHaveValue("original");
});

test("Dispersão mostra os meses de X e Y, e a faixa de incerteza acompanha o resultado", async ({ page }) => {
  await page.goto("#relations?v=1&relation-x=432&relation-y=21084&relation-xm=diff_pp&relation-ym=diff_pp&lag=6");
  const scatter = page.locator(".relation-scatter .js-plotly-plot");
  await expect(scatter).toBeVisible();
  expect(await scatter.evaluate(p => p.data[0].text)).toContain("Y de 08/2013 · X de 02/2013");
  await expect(page.locator("#correlation-range")).toHaveText(/^Faixa provável \(95%\): −?0,\d{2} a 0,\d{2}\./);
  await expect(page.getByText("Entre 25 opções, a maior correlação pode ser coincidência.")).toBeVisible();
  await expect(page.locator("#rolling-correlation .message")).toHaveCount(0);
  await page.goto("#relations?v=1&relation-x=432&relation-y=21084&relation-xm=original&relation-ym=original&lag=0");
  await expect(scatter).toBeVisible();
  expect(await scatter.evaluate(p => p.data[0].text)).toContain("08/2013");
  await expect(page.locator("#rolling-correlation .message")).toContainText("X e Y mudam devagar");
  await expect(page.locator("#correlation-range")).toContainText("Sem faixa de incerteza");
  await page.goto("#relations?v=1&relation-x=20539&relation-y=21084&relation-xm=real_yoy_pct&relation-ym=diff_pp&lag=0");
  await expect(page.locator("#rolling-correlation .message")).toContainText("repetem 11 dos 12 meses");
  await page.setViewportSize({ width: 360, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
