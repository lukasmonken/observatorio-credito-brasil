import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const url = "#composition?v=1&composition-view=detail";
const detail = JSON.parse(await readFile(new URL("../../data/extensions/credit_detail.json", import.meta.url), "utf8"));
const fmt = v => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);

test("Crédito livre usa o total e a referência do segmento, inclusive no CSV", async ({ page }) => {
  await page.goto(url);
  const rows = page.locator("main table").first().locator("tbody tr");
  await expect(rows).toHaveCount(7);
  const i = detail.dates.length - 2;
  await page.locator("#detail-date").selectOption(detail.dates[i]);
  for (const [segment, balance, total, arrears, term] of [
    ["PF", 20579, 20570, 21119, 20884], ["PJ", 20550, 20543, 21093, 20863],
  ]) {
    await page.locator("#detail-segment").selectOption(segment);
    const value = code => detail.series[code][i];
    await expect(rows).toHaveCount(segment === "PF" ? 7 : 9);
    await expect(rows.first().locator("td.numeric")).toHaveText([
      value(balance).toLocaleString("pt-BR", { maximumFractionDigits: 0 }), fmt(100 * value(balance) / value(total)), fmt(value(arrears)), fmt(value(term)),
    ]);
    await page.locator("#detail-metric").selectOption("share");
    await expect.poll(() => page.locator("main .js-plotly-plot").evaluate(n => n.data[0].y.at(-1)))
      .toBeCloseTo(100 * value(balance) / value(total));
  }
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar histórico do segmento · CSV" }).click();
  const csv = await readFile(await (await download).path(), "utf8");
  expect(csv).toContain("SGS total livre");
  expect(csv).toContain('"20550";"20543";"21093";"20863";"20725"');
  expect(csv).toContain(detail.dates[i]);
  expect(csv).not.toContain(detail.dates.at(-1));
  expect(csv).not.toContain('"PF"');
});

test("Prazo ausente não vira zero e o link preserva modalidade e medida", async ({ page }) => {
  await page.goto(url + "&detail-segment=PF&detail-modality=20587&detail-metric=term");
  await expect(page.getByText(/Prazo indisponível para Cartão rotativo/)).toBeVisible();
  await expect(page.locator("main .chart")).toHaveCount(0);
  await page.locator("#detail-modality").selectOption("20588");
  await expect(page.locator("main .js-plotly-plot")).toBeVisible();
  await page.reload();
  await expect(page.locator("#detail-modality")).toHaveValue("20588");
  await expect(page.locator("#detail-metric")).toHaveValue("term");
  await expect.poll(() => page.locator("main .js-plotly-plot").evaluate(n => n.data[0].y))
    .toEqual(detail.series[20892]);
  await page.locator("#detail-metric").selectOption("default");
  await expect(page.locator(".methodology-break")).toBeVisible();
  const panel = page.locator(".technical-details");
  await expect(panel).toHaveJSProperty("open", false);
  await panel.locator("summary").click();
  await panel.getByText("Indicador de Custo do Crédito").click();
  await expect(page.locator("#explorer-code")).toHaveValue("25351");
});

test("Juros por modalidade seguem a ordem, a referência e o segmento", async ({ page }) => {
  await page.goto("#credit");
  await page.getByRole("link", { name: "Juros por modalidade" }).click();
  const items = page.locator(".rate-ranking li");
  for (const [segment, count] of [["PF", 7], ["PJ", 9]]) {
    await page.locator("#detail-segment").selectOption(segment);
    await expect(items).toHaveCount(count);
    for (const i of [detail.dates.length - 1, detail.dates.length - 14, 3]) {
      await page.locator("#detail-date").selectOption(detail.dates[i]);
      const expected = detail.modalities.filter(m => m.segment === segment)
        .map(m => [m.name, detail.series[m.rate]]).sort((a, b) => b[1][i] - a[1][i]);
      await expect(items.locator("strong")).toHaveText(expected.map(([, v]) => fmt(v[i]) + "% a.a."));
      await expect(items.locator("span:first-child")).toHaveText(expected.map(([name]) => name));
      const [, top] = expected[0];
      const monthly = fmt(100 * ((1 + top[i] / 100) ** (1 / 12) - 1)) + "% a.m.";
      const change = top[i] - top[i - 12];
      await expect(items.locator("small").first()).toHaveText(i < 12 ? monthly
        : monthly + " · " + (change > 0 ? "+" : "") + fmt(change).replace("-", "−") + " p.p. em 12 meses");
    }
  }
  await page.locator("#detail-date").selectOption(detail.dates.at(-1));
  await page.locator("#detail-segment").selectOption("PF");
  await page.locator("#detail-modality").selectOption("20587");
  await expect(page.locator("#detail-metric")).toHaveValue("rate");
  await expect.poll(() => page.locator("main .js-plotly-plot").evaluate(n => n.data[0].y)).toEqual(detail.series[22022]);
  await page.setViewportSize({ width: 360, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
