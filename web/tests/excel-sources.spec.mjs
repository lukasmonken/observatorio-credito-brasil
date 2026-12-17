import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import ExcelJS from "exceljs";

const read = async name => JSON.parse(await readFile(new URL("../generated/" + name, import.meta.url), "utf8"));
const { catalog, manifest } = await read((await read("site.json")).data);

test("Excel do Explorador distingue produtor, distribuição, unidades e base de preços", async ({ page }) => {
  for (const code of [20539, 21084, 433, 24382]) {
    const spec = catalog.find(s => s.code === code);
    await page.goto("#explorer?v=1&explorer-code=" + code + "&explorerstart=2024-12-01&explorerend=2025-02-01");
    await expect(page.locator("#explorer-code")).toHaveValue(String(code));
    const download = page.waitForEvent("download");
    await page.locator("#download-excel").click();
    const book = new ExcelJS.Workbook();
    await book.xlsx.readFile(await (await download).path());
    const fields = name => Object.fromEntries(
      book.getWorksheet(name).getSheetValues().slice(2).map(row => [row[1], row[2]]),
    );
    const indicator = fields("Indicador");
    const data = book.getWorksheet("Dados");
    expect(data.rowCount).toBe(4);
    expect(data.getCell("A2").value).toBe(String(code));
    expect(data.getCell("E2").value).toBe(spec.unit);
    expect(data.getCell("F2").value).toBe(spec.source);
    expect(indicator["Produtor"]).toBe(spec.producer);
    expect(indicator["Distribuidor"]).toBe(spec.distributor);
    expect(indicator["Fonte oficial e metadados"]).toBe(spec.source_url);
    expect(indicator["Unidade original"]).toBe(spec.unit);
    expect(indicator["Unidade nos metadados oficiais"]).toBe(spec.official_unit);
    expect(indicator["Limitações"].split("\n")).toEqual(spec.limitations);
    const priceBase = fields("Metodologia")["Mês-base dos valores reais"];
    if (code === 20539) {
      expect(indicator["Unidade original"]).toBe("R$ milhões");
      expect(priceBase).toBe(manifest.price_base_month.slice(0, 7));
    } else if (code === 24382) {
      expect(indicator["Tratamento temporal"]).toContain("trimestre móvel");
      expect(priceBase).toBe(spec.income_price_base);
    } else {
      expect(priceBase).toBe("Não se aplica");
    }
  }
});
