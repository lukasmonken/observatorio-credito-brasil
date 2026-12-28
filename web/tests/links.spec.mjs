import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";

const params = async page => page.evaluate(() => Object.fromEntries(new URLSearchParams(location.hash.split("?")[1] || "")));
const time = /start|end|reference|month|quarter|date|baseline|compare/;
const timeKeys = async page => Object.keys(await params(page)).filter(key => time.test(key));

test("Abrir e recarregar uma página não grava datas no link", async ({ page }) => {
  for (const [route, ready] of [
    ["#fiscal", "#fiscal-reference"], ["#fiscal?v=1&fiscal-view=tesouro", "#treasury-reference"],
    ["#labor", "#labor-reference"], ["#external", "#external-reference"], ["#activity", "#activity-quarter"],
    ["#composition", "#composition-month"], ["#inflation", "#inflation-group-month"],
    ["#credit?v=1&credit-view=focus", "#focus-reference"], ["#credit?v=1&credit-view=concessions", "#concessions-reference"],
    ["#credit?v=1&credit-view=focus-actual", "#actualend"], ["#comparison?v=1&comparison-view=money", "#moneyend"],
    ["#explorer", "#explorerend"], ["#relations", "#relationsend"], ["#revisions", "#compare-final"], ["#ifdata", "#ifdata-date"],
  ]) await test.step(route, async () => {
    await page.goto(route);
    await expect(page.locator(ready)).toBeAttached();
    expect(await timeKeys(page)).toEqual([]);
    await page.reload();
    await expect(page.locator(ready)).toBeAttached();
    expect(await timeKeys(page)).toEqual([]);
    for (const href of await page.locator("nav a, .panel-views a").evaluateAll(nodes => nodes.map(a => a.hash)))
      expect(href).not.toMatch(/start=|end=|reference=|-date=/);
  });
});

test("Data escolhida permanece no link, na recarga e em links antigos", async ({ page }) => {
  await page.goto("#fiscal");
  await page.locator("#fiscalstart").selectOption("2020-01-01");
  await page.locator("#fiscal-reference").selectOption("2025-01-01");
  expect(await params(page)).toMatchObject({ fiscalstart: "2020-01-01", "fiscal-reference": "2025-01-01" });
  expect(await params(page)).not.toHaveProperty("fiscalend");
  await page.reload();
  await expect(page.locator("#fiscalstart")).toHaveValue("2020-01-01");
  await expect(page.locator("#fiscal-reference")).toHaveValue("2025-01-01");
  // Um link antigo com dia qualquer vale pelo mês. Fora da base, o mês continua na lista.
  await page.goto("#explorer?v=1&explorer-code=433&explorerstart=2020-03-15&explorerend=2031-02-01");
  await expect(page.locator("#explorerstart")).toHaveValue("2020-03-01");
  await expect(page.locator("#explorerend")).toHaveValue("2031-02-01");
  await expect(page.locator("#explorerend option:checked")).toHaveText("02/2031");
});

test("Base nova avança o padrão e preserva a data escolhida", async ({ page }) => {
  await page.clock.install();
  let shift = false;
  const add = date => {
    const n = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
    return Math.floor(n / 12) + "-" + String(n % 12 + 1).padStart(2, "0") + "-01";
  };
  const cache = {};
  const build = async route => {
    if (cache.config) return;
    const base = new URL("./", page.url() === "about:blank" ? route.request().url() : page.url()).href;
    const config = await (await route.fetch({ url: base + "site.json" })).json();
    const payload = await (await route.fetch({ url: base + config.data })).json();
    const codes = new Set(payload.catalog.filter(s => s.classification === "Contas públicas").map(s => s.code));
    const last = payload.rows.filter(r => codes.has(r.code)).map(r => r.date).sort().at(-1);
    payload.rows.push(...payload.rows.filter(r => codes.has(r.code) && r.date === last).map(r => ({ ...r, date: add(last) })));
    payload.manifest.rows = payload.rows.length;
    const body = JSON.stringify(payload), sha256 = createHash("sha256").update(body).digest("hex");
    Object.assign(cache, { last, body, config: { ...config, sha256, data: `data-${sha256.slice(0, 16)}.json` } });
  };
  await page.route("**/site.json", async route => {
    await build(route);
    return shift ? route.fulfill({ json: cache.config }) : route.continue();
  });
  await page.route("**/data-*.json", route => shift ? route.fulfill({ body: cache.body, contentType: "application/json" }) : route.continue());
  await page.goto("#fiscal");
  await expect(page.locator("#fiscal-reference")).toHaveValue(cache.last ?? /./);
  await page.locator("#fiscalstart").selectOption("2020-01-01");
  shift = true;
  await page.clock.runFor(301000);
  await expect(page.locator("#fiscal-reference")).toHaveValue(add(cache.last));
  await expect(page.locator("#fiscalend")).toHaveValue(add(cache.last));
  await expect(page.locator("#fiscalstart")).toHaveValue("2020-01-01");
  expect(await timeKeys(page)).toEqual(["fiscalstart"]);
});

test("Mês pelo teclado e indicador removido mantêm o foco", async ({ page }) => {
  await page.goto("#explorer");
  const start = page.locator("#explorerstart");
  const before = await start.inputValue();
  await start.focus();
  await page.keyboard.press("ArrowUp");
  await expect(start).not.toHaveValue(before);
  await expect(start).toBeFocused();
  expect(await start.inputValue()).toMatch(/^\d{4}-\d{2}-01$/);

  await page.goto("#comparison");
  const remove = page.locator('[data-picker="comparison-codes"] .picker-tag button');
  await expect(remove).toHaveCount(3);
  const second = await remove.nth(1).getAttribute("aria-label");
  await remove.first().focus();
  await page.keyboard.press("Enter");
  await expect(remove).toHaveCount(2);
  await expect(remove.first()).toBeFocused();
  await expect(remove.first()).toHaveAttribute("aria-label", second);
  await remove.last().focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#comparison-codes-toggle")).toBeFocused();
});

test("Revisões baixa o histórico à parte, aplica a data ao sair do campo e permite tentar de novo", async ({ page }) => {
  let requests = 0;
  // As duas repetições automáticas também falham. Só então aparece o erro.
  await page.route("**/history-*.json", route => ++requests <= 3 ? route.abort() : route.continue());
  await page.goto("#credit");
  await expect(page.locator(".js-plotly-plot").first()).toBeVisible();
  expect(requests).toBe(0);
  await page.goto("#revisions");
  await expect(page.locator("main .error")).toContainText("Não foi possível validar o histórico de revisões.");
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  const count = page.locator("main .actions small").first();
  await expect(count).toContainText("registros");
  const all = await count.textContent();
  const field = page.locator("#revision-end");
  const first = await page.locator("#revision-start").inputValue();
  await field.fill(first);
  await expect(field).toBeFocused();
  await expect(count).toHaveText(all);
  await page.keyboard.press("Enter");
  await expect(field).toBeFocused();
  await expect(count).not.toHaveText(all);
  expect((await params(page))["revision-end"]).toBe(first);
  await field.fill("");
  await field.blur();
  await expect(count).toHaveText(all);
  expect(await timeKeys(page)).toEqual([]);
  expect(requests).toBe(4);
});
