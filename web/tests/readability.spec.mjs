import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const read = file => readFileSync(new URL("../generated/" + file, import.meta.url), "utf8");
const config = JSON.parse(read("site.json"));
const data = JSON.parse(read(config.data));
const latest = code => data.rows.findLast(r => r.code === code && Number.isFinite(r.original));
const pt = value => value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace("-", "−");
const plot = page => page.locator("main .js-plotly-plot").first();

test("O primeiro gráfico aparece logo e nada transborda no celular", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [name, limit] of Object.entries({
    inflation: 1000, activity: 1000, external: 1000, credit: 1000, family: 1000, labor: 1100, fiscal: 1100, composition: 1100,
  })) {
    await page.goto("#" + name);
    await expect(page.locator("#page-heading")).toBeVisible();
    await expect(plot(page).locator(".main-svg").first()).toBeVisible();
    expect(await plot(page).evaluate(n => n.getBoundingClientRect().top + scrollY), name).toBeLessThan(limit);
  }
  await page.setViewportSize({ width: 320, height: 800 });
  for (const name of ["overview", "inflation", "activity", "external", "credit", "family", "labor", "fiscal", "composition", "quality", "revisions", "explorer", "calendar"]) {
    await page.goto("#" + name);
    await expect(page.locator("#share-url")).toBeAttached();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth), { message: name }).toBeLessThanOrEqual(320);
  }
});

test("Famílias e Juros abrem com os números da Visão geral e uma só nota contábil", async ({ page }) => {
  await page.goto("#family");
  const cards = page.locator(".latest-cards .kpi");
  await expect(cards.locator(".value")).toHaveText([21084, 29037, 29034].map(code => pt(latest(code).original) + "%"));
  await expect(page.locator("main .js-plotly-plot")).toHaveCount(4);
  await expect(page.locator(".methodology-break")).toHaveCount(1);
  for (const n of [2, 3])
    await expect(page.locator("main .chart").nth(n)).toHaveAccessibleDescription(/novas regras/);
  // Os cartões mostram a última leitura, qualquer que seja o período dos gráficos.
  await page.locator("#familyend").selectOption("2020-01-01");
  await expect(cards.first().locator(".value")).toHaveText(pt(latest(21084).original) + "%");
  await page.goto("#credit");
  await expect(cards.locator(".label")).toHaveText(["Meta Selic", "Juros médios de novas operações", "Inadimplência total"]);
  await expect(cards.nth(1).locator(".value")).toHaveText(pt(latest(20714).original) + "% a.a.");
  await expect(cards.nth(2).locator(".value")).toHaveText(pt(latest(21082).original) + "%");
  const selic = await cards.first().innerText();
  await page.goto("#overview");
  expect((await page.locator(".overview-kpis .kpi").nth(2).innerText()).replace(/\s+/g, " ")).toBe(selic.replace(/\s+/g, " "));
  await page.goto("#credit?v=1&credit-view=concessions");
  await expect(page.locator(".concessions-cards")).toBeVisible();
  await expect(page.locator(".latest-cards")).toHaveCount(0);
});

test("Composição informa a cobertura calculada das modalidades", async ({ page }) => {
  await page.goto("#composition");
  const codes = data.catalog.filter(s => s.credit_composition && s.segment === "PF").map(s => s.code);
  const month = await page.locator("#composition-month").inputValue();
  const value = code => data.rows.find(r => r.code === code && r.date === month).original;
  const share = 100 * codes.reduce((sum, code) => sum + value(code), 0) / value(20541);
  await expect(page.locator(".composition-kpis .kpi").nth(1)).toContainText(
    share.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%do crédito PF");
  await expect(plot(page)).toBeVisible();
  for (const code of codes.slice(1)) await page.locator("#composition-PF-" + code).uncheck();
  await expect.poll(() => plot(page).evaluate(n => n.data.map(t => t.line.color))).toEqual(["#1f4e96"]);
  await expect(page.locator(".swatch")).toHaveCount(0);
});

test("Eixos em trilhões e bilhões preservam os pontos originais e acompanham a ampliação", async ({ page }) => {
  await page.goto("#explorer?v=1&explorer-code=20539");
  await expect(page.locator(".chart-units")).toHaveText("R$ trilhões");
  const state = () => plot(page).evaluate(n => ({
    y: n.data[0].y, ticks: [...n.querySelectorAll(".ytick text")].map(t => t.textContent),
  }));
  const before = await state();
  expect(before.y).toEqual(data.rows.filter(r => r.code === 20539).map(r => r.original));
  expect(before.ticks.length).toBeGreaterThan(2);
  for (const tick of before.ticks) expect(tick).toMatch(/^−?[\d.]+(,\d+)?$/);
  // Um recorte estreito ganha marcas próprias, sem alterar os dados.
  const box = await plot(page).locator(".nsewdrag").first().boundingBox();
  await page.mouse.move(box.x + 300, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 600, box.y + 100, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await state()).ticks.join()).not.toBe(before.ticks.join());
  expect((await state()).ticks.length).toBeGreaterThan(2);
  expect((await state()).y).toEqual(before.y);
  for (const hash of ["#external?v=1&external-code=3546", "#labor?v=1&labor-code=24379", "#credit", "#activity"]) {
    await page.goto(hash);
    await expect(plot(page).locator(".ytick text").first()).toBeAttached();
    for (const tick of await page.locator(".ytick text").allTextContents()) expect(tick).not.toMatch(/[a-zµ]/i);
  }
});

test("Imagem do gráfico usa a escala do eixo", async ({ page }) => {
  await page.goto("#explorer?v=1&explorer-code=20539");
  const panel = page.locator("main .chart-export");
  await panel.getByRole("button", { name: "Baixar gráfico" }).click();
  await panel.locator('[data-export-field="format"]').selectOption("svg");
  await expect(panel.locator(".export-dialog")).toHaveAttribute("aria-busy", "false", { timeout: 30000 });
  await expect(panel.locator(".export-preview")).toBeVisible();
  const ticks = await panel.locator(".export-preview").evaluate(img => {
    const doc = new DOMParser().parseFromString(decodeURIComponent(img.src.split(",").slice(1).join(",")), "image/svg+xml");
    return [...doc.querySelectorAll(".ytick text, .ytitle")].map(t => t.textContent);
  });
  expect(ticks.at(-1)).toBe("R$ trilhões");
  for (const tick of ticks.slice(0, -1)) expect(Number(tick.replace(",", "."))).toBeLessThan(20);
});

test("Inflação mostra a meta só com o IPCA em 12 meses e desde 2025", async ({ page }) => {
  const shapes = () => plot(page).evaluate(n => n.layout.shapes.map(s => [s.type, s.x0, s.y0, s.y1]));
  await page.goto("#inflation");
  await expect(plot(page)).toBeVisible();
  expect(await shapes()).toEqual([["rect", "2025-01-01", 1.5, 4.5], ["line", "2025-01-01", 3, 3]]);
  const value = data.rows.findLast(r => r.code === 433 && Number.isFinite(r.inflation12)).inflation12;
  const reading = page.locator(".target-reading");
  await expect(reading).toContainText(`${pt(value)}% em`);
  await expect(reading).toContainText(value > 4.5 ? "acima do limite de tolerância"
    : value < 1.5 ? "abaixo do limite de tolerância" : "dentro do intervalo de tolerância");
  await expect(page.locator("main")).not.toContainText("meta descumprida");
  await expect(reading.getByRole("link")).toHaveAttribute("href", /^https:\/\/www\.bcb\.gov\.br\//);
  await page.locator("#inflation-metric").selectOption("original");
  await expect(reading).toHaveCount(0);
  await expect(plot(page)).toBeVisible();
  expect(await shapes()).toEqual([]);
  // Links com filtros explícitos seguem como foram compartilhados.
  await page.goto("#inflation?v=1&inflation-metric=inflation12&inflation-codes=%5B%22189%22%2C%22188%22%5D");
  await expect(page.locator("#inflation-metric")).toHaveValue("inflation12");
  await expect(plot(page)).toBeVisible();
  expect(await shapes()).toEqual([]);
  await expect(reading).toHaveCount(0);
  await page.goto("#inflation?v=1&inflationend=2024-12-01");
  await expect(plot(page)).toBeVisible();
  expect(await shapes()).toEqual([]);
  await expect(reading).toHaveCount(0);
});

test("Páginas de apoio usam português e deixam identificadores para o CSV", async ({ page }) => {
  await page.goto("#revisions");
  const count = page.locator("main .actions small").first();
  await expect(count).toContainText("registros");
  const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-/;
  await page.getByText("Comparações entre coletas, inclusive sem mudanças").click();
  await page.getByText("Comparar duas coletas", { exact: true }).click();
  await page.getByRole("button", { name: "Comparar coletas" }).click();
  expect(await page.locator("main").innerText()).not.toMatch(uuid);
  await expect(page.locator("main th")).not.toContainText([/snapshot|detected|revision/]);
  for (const text of await page.locator("main table").first().locator("td.numeric").allTextContents())
    expect(text).toMatch(/^(—|−?\d{1,3}(\.\d{3})*(,\d+)?)$/);
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar histórico filtrado · CSV" }).click();
  expect(readFileSync(await (await pending).path(), "utf8")).toMatch(uuid);
  await page.goto("#quality");
  await expect(page.getByText("Validações da coleta", { exact: true })).toBeVisible();
  await expect(page.locator("main pre")).toHaveCount(0);
  await page.getByText("Cobertura das séries", { exact: true }).click();
  await page.getByText("Validações da coleta", { exact: true }).click();
  const headers = await page.locator("main th").allInnerTexts();
  for (const name of ["Periodicidade", "Verificação", "Resultado"]) expect(headers).toContain(name);
  expect(headers.join()).not.toMatch(/check_name|severity|frequency|source/);
});

test("O mandato de 2027 aparece com o primeiro dado, sem nome de governante", async ({ page }) => {
  const route = "#comparison?v=1&comparison-view=periods";
  await page.goto(route);
  const options = page.locator("#period-b option");
  if (data.rows.every(r => r.date < "2027-01-01")) await expect(options).not.toContainText(["Mandato iniciado em 2027"]);
  const payload = structuredClone(data);
  payload.rows = payload.rows.filter(r => r.date < "2027-01-01");
  payload.rows.push({ ...latest(432), date: "2027-01-01", original: 13 });
  payload.manifest.rows = payload.rows.length;
  const body = JSON.stringify(payload), sha256 = createHash("sha256").update(body).digest("hex");
  const file = "data-" + sha256.slice(0, 16) + ".json";
  await page.route("**/site.json", r => r.fulfill({ json: { ...config, data: file, sha256 } }));
  await page.route("**/" + file, r => r.fulfill({ body, contentType: "application/json" }));
  await page.goto("about:blank");
  await page.goto(route + "&period-code=432&period-b=mandato-2027");
  await expect(options.first()).toHaveText("Mandato iniciado em 2027 · desde 01/2027");
  await expect(page.locator("#period-b")).toHaveValue("mandato-2027");
  await expect(page.locator(".period-cards .kpi").nth(1)).toContainText("13,00% a.a.");
  await expect(page.locator(".period-cards .kpi").nth(1)).toContainText("01/2027–01/2027 · 1 mês");
});

test("O formato dos downloads fica no fim e a nota da Selic só no Explorador", async ({ page }) => {
  await page.goto("#explorer");
  await expect(page.getByText("A Selic considera apenas meses concluídos.")).toHaveCount(1);
  await expect(page.locator("main > .page-tools:last-child .export-settings summary")).toHaveText("Formato dos downloads");
  await page.locator("#explorer-code").selectOption("433");
  await expect(page.getByText("A Selic considera apenas meses concluídos.")).toHaveCount(0);
  for (const name of ["inflation", "labor", "family"]) {
    await page.goto("#" + name);
    await expect(plot(page)).toBeVisible();
    await expect(page.locator("main")).not.toContainText("A Selic considera");
  }
});

test("Ocultar a maior série na legenda mantém os números do eixo", async ({ page }) => {
  await page.goto("#composition");
  const chart = plot(page);
  await expect(chart.locator(".legendtoggle").first()).toBeVisible();
  const largest = await chart.evaluate(n => n.data.map((t, i) => [Math.max(...Array.from(t.y, Number).filter(Number.isFinite)), i])
    .sort((a, b) => b[0] - a[0]).slice(0, 3).map(([, i]) => i));
  for (const i of largest) {
    const name = await chart.evaluate((n, index) => n.data[index].name, i);
    await chart.locator(".legend .traces").filter({ hasText: name }).locator(".legendtoggle").click();
    await expect.poll(() => chart.evaluate((n, index) => n.data[index].visible, i)).toBe("legendonly");
  }
  await expect.poll(() => chart.locator(".ytick text").count()).toBeGreaterThan(2);
});

test("No celular, todas as abas de Juros e crédito ficam à vista e a metodologia não alarga a página", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("#credit");
  const tabs = page.locator(".panel-views a");
  await expect(tabs).toHaveCount(4);
  for (const box of await tabs.evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().right))) expect(box).toBeLessThanOrEqual(390);
  for (const name of ["quality", "dictionary"]) {
    await page.goto("#" + name);
    await page.getByText("Metodologia econômica completa").click();
    await expect(page.locator(".methodology")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(390);
  }
});
