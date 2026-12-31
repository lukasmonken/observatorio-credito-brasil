import { test, expect } from "@playwright/test";
import { pageCount as pages, printPdf } from "../src/bulletin-pdf.js";

test("Boletim completo reúne capa, sumário e seis temas em todas as edições", async ({ page }) => {
  await page.goto("#bulletin");
  await expect(page.locator("#bulletin-month option")).toHaveCount(12);
  const months = await page.locator("#bulletin-month option").evaluateAll(list => list.map(o => o.value.slice(0, 7))), link = page.getByRole("link", { name: "Baixar boletim completo · PDF" });
  await expect(link).toHaveAttribute("href", `./boletim/completo-${months[0]}.pdf`);
  await expect(link).toHaveAttribute("download", `completo-${months[0]}.pdf`);
  for (const month of months) expect(pages(await (await page.request.get(`boletim/completo-${month}.pdf`)).body()), month).toBe(2 + 6 * 4);
});

test("PDF que passaria do limite encolhe até caber", async ({ page }) => {
  const sheet = lines => `<!doctype html><style>@page { size: A4; margin: 0 0 14mm; } body { margin: 0; } p { margin: 0; height: 10mm; }</style>${"<p>linha</p>".repeat(lines)}`;
  expect(pages(await printPdf(page, sheet(28), 1))).toBe(1);
  expect(pages(await printPdf(page, sheet(30), 1))).toBe(1);
  expect(pages(await printPdf(page, sheet(30), 2))).toBe(2);
  expect(pages(await printPdf(page, sheet(28 * 12 + 1), 12))).toBe(12);
  expect(pages(await printPdf(page, sheet(28 * 26), 26))).toBe(26);
  // Muito acima do limite, a publicação para com o nome do arquivo.
  await expect(printPdf(page, sheet(60), 1, "boletim/teste.pdf")).rejects.toThrow("boletim/teste.pdf ficou com 2 páginas, e o limite é 1");
});
