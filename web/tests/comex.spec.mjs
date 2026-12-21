import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const trade = JSON.parse(readFileSync(new URL("../../data/extensions/comex.json", import.meta.url), "utf8"));
const format = v => (v / 1e6).toLocaleString("pt-BR", {
  minimumFractionDigits: v && Math.abs(v) < 10000 ? 6 : 2,
  maximumFractionDigits: v && Math.abs(v) < 10000 ? 6 : 2,
});
const route = "#external?v=1&external-view=comex";

test("Comex Stat confere com o total nacional e segue separado do BCB", async ({page}) => {
  await page.goto("#external");
  await page.getByRole("link", {name: "Comércio por parceiro e produto"}).click();
  await expect(page.locator("#metadata")).toContainText("MDIC");
  const [x, m] = trade.totals.at(-1);
  await expect(page.locator(".comex-cards .value")).toHaveText([x, m, x - m].map(format));
  await expect(page.locator(".external-kpis")).toHaveCount(0);
  await expect(page.locator(".comex-chart .chart-export")).toBeVisible();
  const plot = await page.locator(".comex-chart .js-plotly-plot").evaluate(node => node.data.map(t => t.y));
  expect(plot).toEqual([0, 1].map(i => trade.totals.map(pair => pair[i] / 1e6)));
  await page.locator("#comex-rank").selectOption("product");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", {name:"Baixar composição · CSV"}).click();
  const lines = readFileSync(await (await pending).path(), "utf8").trim().split("\r\n");
  expect(lines[0]).toContain('"Produto (SH2)"');
  expect(lines.join("\n")).toContain("27 · ");
  await page.getByText("Fonte e metodologia · Comex Stat", {exact:true}).click();
  await expect(page.getByText(/mudança de propriedade econômica/)).toBeVisible();
  await page.getByRole("link", {name: "Câmbio e balanço de pagamentos"}).click();
  await expect(page.locator(".external-kpis")).toBeVisible();
  await expect(page.locator(".comex-cards")).toHaveCount(0);
});

test("Cruzamento parceiro e produto persiste no link e no CSV em dólares", async ({page}) => {
  await page.goto(route);
  const country = trade.countries[0], code = "27", ref = trade.months.at(-2);
  const values = trade.series.find(([c, k]) => c === country && k === code);
  await page.locator("#comex-country").selectOption(country);
  await page.locator("#comex-product").selectOption(code);
  await page.locator("#comex-reference").selectOption(ref);
  const shared = await page.locator("#share-url").inputValue();
  await page.goto(shared);
  await page.reload();
  await expect(page.locator("#comex-country")).toHaveValue(country);
  await expect(page.locator("#comex-product")).toHaveValue(code);
  await expect(page.locator("#comex-reference")).toHaveValue(ref);
  const [x, m] = values.slice(-4);
  await expect(page.locator(".comex-cards .value")).toHaveText([x, m, x - m].map(format));
  const pending = page.waitForEvent("download");
  await page.getByRole("button", {name: "Baixar histórico · CSV"}).click();
  const lines = readFileSync(await (await pending).path(), "utf8").trim().split("\r\n");
  expect(lines).toHaveLength(trade.months.length + 1);
  expect(lines.at(-2)).toContain(`"${ref}";"${country}";"27 ·`);
  expect(lines.at(-2)).toContain(`"${x}";"${m}";"${x - m}";"US$ FOB"`);
  expect(lines.at(-2)).toContain(trade.source_updated_at);
});

test("Link de uma edição anterior avisa quando uma seleção já saiu da janela", async ({page}) => {
  await page.goto(route + "&comex-reference=1997-01-01&comex-country=Inexistente&comex-product=27");
  await expect(page.getByText(/Parte da seleção saiu da janela/)).toBeVisible();
  await expect(page.locator("#comex-country")).toHaveValue("all");
  await expect(page.locator("#comex-product")).toHaveValue("27");
  await expect(page.locator("#comex-reference")).toHaveValue(trade.months.at(-1));
});
