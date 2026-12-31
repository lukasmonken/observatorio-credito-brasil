import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const read = async path => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const routes = [
  "overview", "credit", "composition", "ifdata", "inflation", "labor", "external",
  "activity", "fiscal", "comparison", "family", "explorer", "relations", "revisions",
  "dictionary", "quality", "calendar", "calculators", "bulletin",
];

test("O site restaurado abre as 19 páginas sem consultar fontes externas", async ({ page, baseURL }, info) => {
  const { snapshot_id } = await read("../../data/processed/latest.json");
  expect(snapshot_id).toMatch(/^[\w-]+$/);
  const history = await read(`../../data/processed/${snapshot_id}/revision_history.json`);
  const site = await read("../dist/site.json");
  expect(site.snapshot_id).toBe(snapshot_id);
  expect(site.data).toMatch(/^data-[a-f0-9]{16}\.json$/);
  const data = await read("../dist/" + site.data);
  expect(data.history_meta).toEqual(history);
  const comparisons = history.comparisons.length;
  const events = history.comparisons.flatMap(c => Object.values(c.counts));
  const revisions = await read("../dist/" + site.history.file);
  expect(revisions.snapshot_id).toBe(snapshot_id);
  expect(revisions.events).toHaveLength(events.reduce((total, count) => total + count, 0));
  expect(data.monitoring.started_at).toBe((await read("../../data/processed/monitoring.json")).started_at);

  const errors = [], loaded = new Set();
  const origin = new URL(baseURL).origin;
  await page.context().route(/^https?:\/\//, route => {
    const request = new URL(route.request().url());
    if (request.origin === origin) return route.continue();
    errors.push("Requisição externa a " + request.origin);
    return route.abort();
  });
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => {
    const path = new URL(response.url()).pathname;
    if (!response.ok()) errors.push(`${response.status()} ${path}`);
    else loaded.add(path.slice(1));
  });

  for (const route of routes) await test.step(route, async () => {
    await page.goto("#" + route);
    const main = page.locator(`main[data-page="${route}"]`);
    await expect(main).toHaveAttribute("data-snapshot", snapshot_id);
    await expect(main.locator("#page-heading")).toBeVisible();
    if (!["revisions", "dictionary", "quality", "calendar", "calculators", "bulletin"].includes(route))
      await expect(main.locator(".js-plotly-plot").first()).toBeVisible();
    if (route === "calculators") await expect(main.locator(".tool-group a")).toHaveCount(17);
    else if (route === "bulletin") {
      const file = await main.getByRole("link", { name: "Baixar boletim · PDF" }).getAttribute("href");
      expect((await (await page.request.get(file)).body()).subarray(0, 5).toString()).toBe("%PDF-");
      await main.getByRole("link", { name: "Inflação", exact: true }).click();
      await expect(main.locator("#bulletin-inflation")).toBeAttached();
      await expect(main.locator(".bulletin-facts li").first()).toBeVisible();
      await main.getByRole("link", { name: "Contas públicas", exact: true }).click();
      await expect(main.locator(".bulletin-facts li")).toHaveCount(5);
    } else if (route === "credit") {
      await main.getByRole("link", { name: "Juro real ex-ante" }).click();
      await expect(main.locator("#focus-reference")).toHaveValue(data.focus.rows.at(-1).date);
      await expect(main.locator(".focus-cards .value")).toHaveCount(3);
      await main.getByRole("link", { name: "Focus × realizado" }).click();
      await main.locator("#actual-indicator").selectOption("selic");
      await expect(main.locator(".actual-cards .value")).toHaveCount(3);
      await expect(main.locator(".js-plotly-plot")).toBeVisible();
    } else if (route === "comparison") {
      for (const [name, selector] of [["Nominal e real", ".money-chart"], ["Governos e períodos", ".period-chart"]]) {
        await main.getByRole("link", {name}).click();
        await expect(main.locator(selector + " .js-plotly-plot")).toBeVisible();
      }
      await main.getByRole("link", { name: "Países" }).click();
      await expect(main.locator("#world-indicator")).toBeVisible();
      await main.getByRole("link", { name: "Retrato do estado" }).click();
      await expect(main.locator("#portrait-state")).toBeVisible();
      await main.getByRole("link", { name: "Vendas do comércio" }).click();
      await expect(main.locator("#retail-state")).toBeVisible();
      await main.getByRole("link", { name: "PIB dos estados" }).click();
      await expect(main.locator("#gdp-state")).toBeVisible();
      await expect(main.locator(".js-plotly-plot").first()).toBeVisible();
    } else if (route === "explorer") {
      await main.locator(".history-context summary").click();
      await expect(main.locator(".history-context meter")).toBeVisible();
    } else if (["external", "activity", "composition", "ifdata"].includes(route)) {
      const [label, filter] = {
        external: ["Comércio por parceiro e produto", "#comex-country"],
        activity: ["Imóveis e construção", "#housing-topic"],
        composition: ["Juros e prazos por modalidade", "#detail-segment"],
        ifdata: ["Juros por banco", "#rates-product"],
      }[route];
      await main.getByRole("link", {name: label}).click();
      await expect(main.locator(filter)).toBeVisible();
      if (route === "ifdata") await expect(main.locator(".rates-table tbody tr").first()).toBeVisible();
      else await expect(main.locator(".js-plotly-plot").first()).toBeVisible();
      if (route === "activity") {
        await main.getByRole("link", { name: "Pix", exact: true }).click();
        await expect(main.locator("#pix-state")).toBeVisible();
        await expect(main.locator(".js-plotly-plot")).toHaveCount(2);
      }
      if (route === "ifdata") {
        await main.getByRole("link", { name: "Tarifas", exact: true }).click();
        await expect(main.locator("#fees-service")).toBeVisible();
        await main.getByRole("link", { name: "Simulador de empréstimo" }).click();
        await expect(main.locator(".js-plotly-plot").first()).toBeVisible();
      }
      if (route === "external") {
        await main.getByRole("link", { name: "Conversor de moedas" }).click();
        await expect(main.locator("#fx-date")).toBeVisible();
        await expect(main.locator(".js-plotly-plot").first()).toBeVisible();
      }
      if (route === "composition") {
        await main.getByRole("link", { name: "Crédito por estado" }).click();
        await expect(main.locator("tbody tr").first()).toBeVisible();
        await expect(main.locator("#states-place")).toBeVisible();
        await expect(main.locator(".js-plotly-plot").first()).toBeVisible();
        await main.getByRole("link", { name: "Crédito por atividade" }).click();
        await expect(main.locator("#sector-item")).toBeVisible();
        await expect(main.locator(".js-plotly-plot").first()).toBeVisible();
      }
    } else if (route === "fiscal") {
      await main.getByRole("link", { name: "Receitas e despesas · Tesouro" }).click();
      await expect(main.locator("#treasuryend")).toHaveValue(data.treasury.rows.at(-1).date);
      await expect(main.locator(".treasury-cards .value")).toHaveCount(3);
      await main.getByRole("link", { name: "Contas em detalhe" }).click();
      await main.getByRole("link", { name: "Despesa total", exact: true }).click();
      await expect(main.locator(".accounts-table tbody tr")).toHaveCount(4);
      await expect(main.locator(".js-plotly-plot")).toBeVisible();
    } else if (route === "labor") {
      await main.locator("#labor-view").selectOption("regional");
      await expect(main.locator("tbody tr")).toHaveCount(5);
      await main.locator("#regional-level").selectOption("N3");
      await expect(main.locator("tbody tr")).toHaveCount(27);
      await main.getByRole("link", { name: "Emprego com carteira" }).click();
      await expect(main.locator("#jobs-sector")).toBeVisible();
      await expect(main.locator(".js-plotly-plot").first()).toBeVisible();
      await main.getByRole("link", { name: "Informalidade e subutilização" }).click();
      await expect(main.locator("#informal-place")).toBeVisible();
      await expect(main.locator(".js-plotly-plot").first()).toBeVisible();
      await main.getByRole("link", { name: "CLT ou PJ" }).click();
      await expect(main.locator("#work-salary")).toBeVisible();
    } else if (route === "inflation") {
      await main.locator("#inflation-view").selectOption("detail");
      for (const index of ["7060", "7062", "7063"]) {
        await main.locator("#ibge-index").selectOption(index);
        await expect(main).toContainText("IBGE/SIDRA · tabela " + index);
        await expect(main.locator("#ibge-month")).toBeVisible();
        await main.locator("#ibge-location").selectOption("3501");
        await main.locator("#ibge-level").selectOption("4");
        await expect.poll(() => main.locator("#ibge-month option").count()).toBeGreaterThanOrEqual(36);
      }
      await main.getByRole("link", { name: "CDI e poupança" }).click();
      await expect(main.locator("#savings-value")).toBeVisible();
      await expect(main.locator(".js-plotly-plot").first()).toBeVisible();
      await main.getByRole("link", { name: "Tesouro Direto", exact: true }).click();
      await expect(main.locator("#direct-title")).toBeVisible();
      await expect(main.locator(".js-plotly-plot").first()).toBeVisible();
      await main.getByRole("link", { name: "Quanto guardar por mês" }).click();
      await expect(main.locator("#goal-value")).toBeVisible();
      await expect(main.locator(".js-plotly-plot").first()).toBeVisible();
    } else if (route === "calendar") {
      await expect(main.locator(".release-list li").first()).toBeVisible();
    } else if (route === "revisions") {
      await expect(main.locator("#compare-final")).toHaveValue(snapshot_id);
      await expect(main.locator("#compare-final option")).toHaveCount(comparisons);
    } else if (route === "dictionary") {
      await expect(main.locator("#dictionary-code option")).toHaveCount(data.catalog.length);
    } else if (route === "quality") {
      const download = page.waitForEvent("download");
      await main.getByRole("link", { name: "Baixar todas as séries · Parquet" }).click();
      const parquet = await readFile(await (await download).path());
      expect(createHash("sha256").update(parquet).digest("hex")).toBe(site.parquet.sha256);
    }
    await expect(main).not.toContainText("Não foi possível");
    await expect(main.locator(".error")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  const supplemental_files = [site.ifdata, site.history, ...site.inflation, ...Object.values(site.extensions),
    ...site.inflation.map(item => item.regional["3501"])].map(item => item.file);
  expect(supplemental_files).toHaveLength(28);
  for (const file of [site.data, ...supplemental_files]) expect(loaded).toContain(file);
  await writeFile(join(info.project.outputDir, "pages.json"), JSON.stringify({
    snapshot_id, routes, supplemental_files, history_rows: revisions.events.length, comparisons,
  }, null, 2));
});
