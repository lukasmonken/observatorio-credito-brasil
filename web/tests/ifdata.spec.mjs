import { openPage } from "./menu.mjs";
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const quarter = "2026-09-01";
const route = "#ifdata?v=1&ifdata-date=" + quarter;
const format = value => value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = value => value == null ? "Indisponível" : format(value) + "%";

function published() {
  const read = file => JSON.parse(readFileSync(new URL("../generated/" + file, import.meta.url), "utf8"));
  const { source_url, collected_at } = read(read("site.json").ifdata.file);
  // A base original confere o formato publicado contra a coleta.
  const { columns, rows } = JSON.parse(readFileSync(new URL("../../data/ifdata/ifdata.json", import.meta.url), "utf8"));
  const entity = code => {
    const found = rows.find(r => r[columns.indexOf("date")] === quarter && r[columns.indexOf("code")] === code);
    return Object.fromEntries(columns.map((key, i) => [key, found[i]]));
  };
  return { entity, source_url, collected_at };
}

async function traces(page) {
  await expect(page.locator(".ifdata-chart .chart-export")).toBeVisible();
  return page.locator(".ifdata-chart .js-plotly-plot").evaluate(plot =>
    plot.data.map(({ x, y, name, connectgaps }) => ({ x, y, name, connectgaps })));
}

async function downloadCSV(page) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar histórico · CSV", exact: true }).click();
  const download = await pending;
  return readFileSync(await download.path(), "utf8").trim().split("\r\n");
}

test("IFData recusa um arquivo alterado e permite repetir o download sem perder a seleção", async ({ page }) => {
  // Acrescentar um espaço preserva o JSON válido e altera apenas o conteúdo verificado pelo hash.
  const file = /\/ifdata-[a-f0-9]{16}\.json$/;
  let attempts = 0;
  await page.route(file, async request => {
    attempts++;
    const response = await request.fetch();
    await request.fulfill({ response, body: (await response.text()) + " " });
  });
  await page.goto(route + "&ifdata-code=C0080329");
  await expect(page.getByRole("alert").filter({ hasText: "IFData" })).toBeVisible({ timeout: 15000 });
  expect(attempts).toBe(3);
  await expect(page.locator(".ifdata-cards")).toHaveCount(0);
  await page.unroute(file);
  await page.getByRole("button", { name: "Tentar novamente", exact: true }).click();
  await expect(page.locator("#ifdata-code")).toHaveAttribute("data-code", "C0080329");
  await expect(page.locator(".ifdata-cards .kpi")).toHaveCount(3);
});

test("IFData é carregado ao abrir o módulo e a busca aceita acentos, teclado e códigos", async ({ page }) => {
  const files = [];
  page.on("request", req => {
    if (/\/ifdata-[a-f0-9]{16}\.json$/.test(req.url())) files.push(req.url());
  });
  await page.goto("./");
  await expect(page.locator("#panorama-code")).toBeVisible();
  expect(files).toHaveLength(0);
  await openPage(page, "Instituições financeiras");
  await page.locator("#ifdata-date").selectOption(quarter);
  await expect(page.locator("#metadata")).toContainText("IFData");
  const primary = page.locator("#ifdata-code");
  await primary.fill("C0080075");
  await primary.press("Enter");
  await expect(primary).toHaveAttribute("data-code", "C0080075");
  await primary.fill("Itaú");
  await expect(page.locator('#ifdata-code-list [aria-selected="true"]')).toContainText("C0080099");
  await primary.press("Escape");
  await expect(primary).toHaveValue(/C0080075/);
  await primary.fill("Itaú");
  await primary.press("Enter");
  const { entity } = published();
  const itau = entity("C0080099");
  await expect(primary).toHaveAttribute("data-code", itau.code);
  await expect(page.locator(".ifdata-cards .value")).toHaveText([itau.basel, itau.cet1, itau.tier1].map(pct));
  await expect(page.locator(".ifdata-summary")).toContainText("3º tri/2026");
  await expect(page.locator(".technical-details p").first()).toBeHidden();
  await page.locator(".technical-details summary").click();
  await expect(page.locator(".technical-details")).toContainText("mesmo tipo e trimestre");
  await page.locator('nav a[data-page="overview"]').click();
  await expect(page.locator("#panorama-code")).toBeVisible();
  await openPage(page, "Instituições financeiras");
  await expect(primary).toHaveAttribute("data-code", itau.code);
  expect(files).toHaveLength(1);
});

test("IFData compara no mesmo trimestre e preserva filtros e unidades no link e no CSV", async ({ page }) => {
  const { entity, source_url, collected_at } = published();
  const itau = entity("C0080099"), bb = entity("C0080329");
  await page.goto(route + "&ifdata-code=" + itau.code);
  const peer = page.locator("#ifdata-compare");
  for (const excluded of [itau.code, "C0080264"]) {
    await peer.fill(excluded);
    await expect(page.locator("#ifdata-compare-list")).toContainText("Nenhuma instituição");
  }
  await peer.fill("Banco do Brasil");
  await expect(page.locator('#ifdata-compare-list [aria-selected="true"]')).toContainText(bb.code);
  await peer.fill(bb.code);
  await page.locator('#ifdata-compare-list [role="option"]').click();
  await page.locator("#ifdata-metric").selectOption("pr");
  const shared = await page.locator("#share-url").inputValue();
  await page.goto(shared);
  await page.reload();
  await expect(peer).toHaveAttribute("data-code", bb.code);
  await expect(page.locator("#ifdata-code")).toHaveAttribute("data-code", itau.code);
  await expect(page.locator("#ifdata-kind")).toHaveValue("group");
  await expect(page.locator("#ifdata-date")).toHaveValue(quarter);
  await expect(page.locator("#ifdata-metric")).toHaveValue("pr");
  await expect(page.locator(".ifdata-cards small").first()).toHaveText("BB · " + pct(bb.basel));
  const pair = [itau, bb];
  await expect(page.locator(".ifdata-figures tbody tr").first().locator("td")).toHaveText(pair.map(row => format(row.pr / 1e6)));
  await expect(page.locator(".ifdata-figures")).toContainText("Lucro líquido · jul–set/2026");
  const series = await traces(page);
  expect(series.map(t => t.x.at(-1))).toEqual([quarter, quarter]);
  expect(series.map(t => t.y.at(-1))).toEqual(pair.map(r => r.pr / 1e6));
  await expect(page.locator(".ifdata-chart > .note")).toContainText("R$ milhões");
  await page.locator(".export-settings summary").click();
  await page.locator("#csv-profile").selectOption("analysis");
  const [header, ...rows] = await downloadCSV(page);
  expect(header).toContain('"basel_pct","cet1_pct","tier1_pct","pr_brl","rwa_brl"');
  for (const bank of pair) {
    const entry = rows.find(r => r.startsWith('"2026-09","3º tri/2026","' + bank.code + '"'));
    expect(entry).toContain('"' + bank.pr + '","' + bank.rwa + '"');
    expect(entry).toContain('"jul–set/2026"');
    expect(entry).toContain(source_url);
    expect(entry).toContain(collected_at);
  }
  await page.locator("#ifdata-metric").selectOption("assets");
  expect((await traces(page)).map(t => t.x[0])).toEqual(["2025-03-01", "2025-03-01"]);
  await page.locator("#ifdata-date").selectOption("2024-12-01");
  await expect(page.locator("#ifdata-metric")).toHaveValue("basel");
  await expect(page.locator(".ifdata-figures")).not.toContainText("Lucro líquido");
  expect((await traces(page)).map(t => t.x.at(-1))).toEqual(["2024-12-01", "2024-12-01"]);
});

test("IFData trata tipos pelo cadastro do trimestre e interrompe a curva nas lacunas", async ({ page }) => {
  // Fator aparece como independente em 12/2021. Não usar seu índice naquele trimestre na série consolidada.
  await page.goto(route + "&ifdata-code=C0080350&ifdata-compare=C0080264");
  await expect(page.locator("#ifdata-compare")).toHaveAttribute("data-code", "");
  const series = await traces(page);
  expect(series).toHaveLength(1);
  const gap = series[0].x.indexOf("2021-12-01");
  expect(gap).toBeGreaterThan(0);
  expect(series[0].connectgaps).toBe(false);
  expect(series[0].y[gap]).toBeNull();
  expect(series[0].y[gap - 1]).toEqual(expect.any(Number));
  expect(series[0].y.at(-1)).toEqual(expect.any(Number));
  await page.locator("#ifdata-compare").fill("C0089007");
  await page.locator("#ifdata-compare").press("Enter");
  await expect(page.locator("#ifdata-compare")).toHaveAttribute("data-code", "C0089007");
  await page.locator("#ifdata-date").selectOption("2026-06-01");
  await expect(page.locator("#ifdata-compare")).toHaveAttribute("data-code", "");
  await expect(page.locator("main")).toContainText("seleção anterior não está disponível");
  await page.locator("#ifdata-kind").selectOption("independent");
  await page.locator("#ifdata-code").fill("C0080264");
  await page.locator("#ifdata-code").press("Enter");
  await expect(page.locator("#ifdata-code")).toHaveAttribute("data-code", "C0080264");
});

test("IFData preserva zeros à esquerda e índices ausentes, inclusive no tema escuro", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(route + "&ifdata-kind=independent&ifdata-code=00068987");
  await expect(page.locator("#ifdata-code")).toHaveAttribute("data-code", "00068987");
  await page.locator("#theme-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".ifdata-cards .value").nth(1)).toHaveText("Indisponível");
  await page.locator("#ifdata-metric").selectOption("cet1");
  const [series] = await traces(page);
  expect(series.y.at(-1)).toBeNull();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const [header, ...rows] = await downloadCSV(page);
  expect(header).toContain('"Código IFData"');
  expect(rows.at(-1)).toContain('"00068987"');
  expect(rows.at(-1)).toContain(';"";"";');
});

test.describe("no celular", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("IFData mostra a comparação sem rolagem interna nem barra sobre a legenda", async ({ page }) => {
    await page.goto(route + "&ifdata-code=C0080099&ifdata-compare=C0080329");
    await traces(page);
    const table = page.locator(".ifdata-figures");
    await expect(table.locator("thead th")).toHaveText(["R$ milhões", "ITAU", "BB"]);
    expect(await table.evaluate(t => [t.scrollHeight - t.clientHeight, t.scrollWidth - t.clientWidth])).toEqual([0, 0]);
    await expect(page.locator(".ifdata-chart .modebar-container")).toBeHidden();
    const top = locator => locator.evaluate(node => node.getBoundingClientRect().top);
    expect(await top(page.locator("#ifdata-date"))).toBe(await top(page.locator("#ifdata-kind")));
    // O texto escolhido cabe inteiro ao lado da seta de cada filtro.
    for (const id of ["#ifdata-date", "#ifdata-kind"]) {
      expect(await page.locator(id).evaluate(node => {
        const style = getComputedStyle(node), context = document.createElement("canvas").getContext("2d");
        context.font = style.font;
        return context.measureText(node.selectedOptions[0].text).width
          <= node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      })).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.locator("#ifdata-compare").tap();
    const list = page.locator("#ifdata-compare-list");
    await expect(list).toBeVisible();
    expect(await list.evaluate(node => node.getBoundingClientRect().bottom)).toBeLessThan(470);
    await page.locator("#ifdata-compare").fill("bradesco");
    await list.getByRole("option").first().tap();
    await expect(page.locator("#ifdata-compare")).toHaveValue(/BRADESCO/);
  });
});
