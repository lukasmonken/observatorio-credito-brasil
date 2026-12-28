import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const income = JSON.parse(await readFile(new URL("../../data/extensions/state_income.json", import.meta.url), "utf8"));
const reais = v => "R$ " + new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(v);
const image = async page => {
  await expect(page.locator(".social-download")).toHaveAttribute("href", /^data:image\/png/);
  const bytes = Buffer.from((await page.locator(".social-download").getAttribute("href")).split(",")[1], "base64");
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20), bytes.length];
};

test("Retrato reúne as fontes do estado e leva à comparação", async ({ page }) => {
  await page.goto("#comparison");
  await page.getByRole("link", { name: "Retrato do estado" }).click();
  const main = page.locator("main");
  await page.locator("#portrait-state").selectOption("BA");
  await expect(main.getByRole("heading", { name: /^Bahia · \dº trimestre de 20\d\d$/ })).toBeVisible();
  const quarter = await main.getByRole("heading", { name: /^Bahia · \dº/ }).textContent();
  const [, q, y] = quarter.match(/(\d)º trimestre de (\d{4})/);
  await expect(main.locator(".kpi .value").first()).toHaveText(reais(income.series[29][income.dates.indexOf(y + "-" + q)]));
  await expect(main.locator(".compare-table tbody tr")).toHaveCount(7);
  await expect(main.getByRole("cell", { name: "Salvador" })).toBeVisible();
  for (const metric of ["income", "informality", "underuse", "default_pf"]) {
    await page.locator("#portrait-metric").selectOption(metric);
    await expect.poll(() => main.locator(".js-plotly-plot").evaluate(n => n.data.map(t => t.name))).toEqual(["Bahia", "Brasil"]);
  }
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar os 27 estados · CSV" }).click();
  expect((await readFile(await (await download).path(), "utf8")).trim().split("\n")).toHaveLength(29);
  await page.locator("#portrait-state").selectOption("AC");
  await expect(main.getByText("não acompanha cidades deste estado")).toBeVisible();
  await page.getByRole("link", { name: "Comparar com outro estado" }).click();
  await expect(page.locator("#compare-a")).toHaveValue("AC");
});

test("Imagem para redes sai nos dois formatos, com os números da tela", async ({ page }) => {
  await page.goto("#comparison?v=1&comparison-view=portrait&portrait-state=BA");
  await page.getByText("Imagem para redes sociais").click();
  await expect(page.locator("#social-card option")).toHaveCount(5);
  await expect(page.locator(".social-preview")).toHaveAttribute("aria-label", /Bahia.*Renda média do trabalho: R\$ [\d.]+.*Informalidade: [\d,]+%/);
  let [width, height, size] = await image(page);
  expect([width, height]).toEqual([1080, 1080]);
  expect(size).toBeGreaterThan(20000);
  await page.locator("#social-shape").selectOption("1920");
  await expect.poll(async () => (await image(page)).slice(0, 2)).toEqual([1080, 1920]);
  const download = page.waitForEvent("download");
  await page.locator(".social-download").click();
  expect((await download).suggestedFilename()).toBe("observatorio-renda-media-do-trabalho.png");
});

test("Imagem existe só onde há números e cabe no celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(() => {
    navigator.canShare = () => true;
    navigator.share = async data => { window.shared = data.files[0].type; };
  });
  await page.goto("#comparison?v=1&comparison-view=portrait");
  await expect(page.locator("#portrait-state")).toBeVisible();
  await page.getByText("Imagem para redes sociais").click();
  await image(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Compartilhar", exact: true }).click();
  expect(await page.evaluate(() => window.shared)).toBe("image/png");
  await page.goto("#dictionary");
  await expect(page.getByRole("heading", { name: "Dicionário e metodologia" })).toBeVisible();
  await expect(page.getByText("Imagem para redes sociais")).toHaveCount(0);
});
