import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const json = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const site = json("../generated/site.json");
const payload = json("../generated/" + site.data);
const route = "#credit?v=1&credit-view=concessions";

// A publicação do catálogo antecede a primeira coleta automática das séries novas.
if (!payload.catalog.some(s => s.code === 24439)) {
  payload.catalog = json("../../catalog.json");
  const specs = payload.catalog.filter(s => s.classification === "Concessões");
  payload.rows = payload.rows.filter(r => !specs.some(s => s.code === r.code));
  for (const s of specs) {
    for (const [i, date] of ["2025-03-01","2026-02-01","2026-03-01"].entries()) {
      const business_days = [19,18,22][i];
      const original = (s.seasonally_adjusted ? 90 : 100) * business_days;
      payload.rows.push({ code:s.code, date, original, business_days,
        daily_average: s.seasonally_adjusted ? null : original / business_days,
        mom_pct: i === 2 ? 22.222 : null, yoy_pct: i === 2 ? 15.789 : null });
    }
  }
  payload.manifest.series = payload.catalog.length;
  payload.manifest.rows = payload.rows.length;
  const body = JSON.stringify(payload);
  const sha256 = createHash("sha256").update(body).digest("hex");
  const file = "data-" + sha256.slice(0,16) + ".json";
  test.beforeEach(async ({page}) => {
    await page.route("**/site.json", r => r.fulfill({json: {...site, data:file, sha256}}));
    await page.route("**/" + file, r => r.fulfill({body, contentType:"application/json"}));
  });
}

const row = (code, date) => payload.rows.find(r => r.code === code && r.date === date);
const money = x => "R$ " + (x / 1000).toLocaleString("pt-BR", {minimumFractionDigits:2, maximumFractionDigits:2}) + " bi";

test("Concessões por segmento usam a série oficial e o mês anterior ao recorte", async ({ page }) => {
  await page.goto("#credit");
  await page.getByRole("link", {name:"Concessões de crédito",exact:true}).click();
  await page.locator("#concessionsstart").selectOption("2026-03-01");
  await page.locator("#concessionsend").selectOption("2026-03-01");
  const cards = page.locator(".concessions-cards .value");
  for (const [segment, code, adjusted] of [["Total",20631,24439],["PF",20633,24441],["PJ",20632,24440]]) {
    await page.locator("#segment").selectOption(segment);
    const actual = row(code,"2026-03-01"), before = row(code,"2026-02-01");
    const seasonal = row(adjusted,"2026-03-01");
    await expect(cards).toHaveText([money(actual.original),money(actual.original / 22),money(seasonal.original)]);
    await expect(page.locator(".summary-range")).toContainText("02/2026 (18 dias úteis)");
    await expect(page.locator(".concessions-chart .chart-export")).toBeVisible();
    const values = await page.locator(".js-plotly-plot").evaluate(n => n.data.map(t => t.y[0]));
    expect(values[0]).toBeCloseTo(actual.mom_pct);
    expect(values[1]).toBeCloseTo(((actual.original / 22) / (before.original / 18) - 1) * 100);
    expect(values[2]).toBeCloseTo(seasonal.mom_pct);
  }
  await page.locator("#concessions-chart").selectOption("daily");
  await page.reload();
  await expect(page.locator("#segment")).toHaveValue("PJ");
  await expect(page.locator("#concessions-chart")).toHaveValue("daily");
  await expect(page.locator("#concessions-reference")).toHaveValue("2026-03-01");
  await expect(page.locator(".concessions-chart .chart-export")).toBeVisible();
  expect(await page.locator(".js-plotly-plot").evaluate(n => n.layout.yaxis.title.text)).toBe("R$ bilhões por dia útil");
  const wait = page.waitForEvent("download");
  await page.getByRole("button",{name:"Baixar concessões · CSV"}).click();
  const file = await wait;
  const lines = readFileSync(await file.path(),"utf8").trim().split("\r\n");
  expect(lines).toHaveLength(2);
  expect(lines[0]).toContain("Dias úteis financeiros");
  expect(lines[0]).toContain("Média por dia útil (R$ milhões)");
  expect(lines[1]).toContain('"20632";"24440"');
  expect(lines[1]).toContain(payload.manifest.snapshot_id);
  expect(lines[1]).toContain("www.anbima.com.br");
  await page.getByRole("link",{name:"Indicadores de crédito",exact:true}).click();
  await expect(page.locator("#credit-view")).toBeVisible();
});

test("Concessões preservam filtros inválidos para correção e usam unidades no Explorador", async ({ page }) => {
  await page.goto(route);
  await page.locator("#concessionsstart").selectOption("2026-03-01");
  await page.locator("#concessionsend").selectOption("2026-02-01");
  await expect(page.locator("main")).toContainText("O início do histórico deve ser anterior");
  await page.locator("#concessionsstart").selectOption("2026-02-01");
  await expect(page.locator(".concessions-cards .kpi")).toHaveCount(3);
  await page.goto("#explorer?v=1&explorer-code=20631&explorer-metric=daily_average");
  await expect(page.locator("#explorer-metric")).toHaveValue("daily_average");
  await expect(page.locator(".chart-export")).toBeVisible();
  expect(await page.locator(".js-plotly-plot").evaluate(n=>n.layout.yaxis.title.text)).toBe("R$ milhões por dia útil");
  await page.locator("#explorer-code").selectOption("24439");
  await expect(page.locator("#explorer-metric option[value=daily_average]")).toHaveCount(0);
});
