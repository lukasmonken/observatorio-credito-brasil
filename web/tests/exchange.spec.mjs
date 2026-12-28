import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const base = JSON.parse(readFileSync(new URL("../../data/extensions/exchange_rates.json", import.meta.url), "utf8"));
const route = "#external?v=1&external-view=exchange", values = page => page.locator("main .kpi .value");

test("Conversor usa a cotação da data, avisa feriado e inverte as moedas", async ({ page }) => {
  await page.goto(route + "&fx-date=2025-12-31");
  await expect(page.locator("main h3").first()).toHaveText("US$ 100,00 em reais");
  await expect(values(page).first()).toHaveText("R$ 550,24");
  await expect(values(page).nth(1)).toHaveText("R$ 5,5024");
  await page.locator("#fx-date").fill("2025-12-25");
  await expect(page.getByText("O site não tem a cotação de 25/12/2025. Vale a do dia útil anterior com dados, 24/12/2025.")).toBeVisible();
  await expect(page).toHaveURL(/fx-date=2025-12-25/);
  await page.locator("#fx-date").fill("2025-12-31");
  await page.getByRole("button", { name: "Inverter moedas" }).click();
  await expect(page.locator("main h3").first()).toHaveText("R$ 100,00 em dólares");
  await expect(values(page).first()).toHaveText("US$ 18,17");
  await page.locator("#fx-from").selectOption("USD");
  await expect(page.getByText("Escolha duas moedas diferentes.")).toBeVisible();
  await page.locator("#fx-to").selectOption("BRL");
  await page.locator("#fx-value").fill("abc");
  await expect(page.getByText("Informe o valor em números.")).toBeVisible();
});

test("Dia com cotação que falta na base não é tratado como dia sem cotação", async ({ page }) => {
  // O Banco Central publicou só parte das moedas em 01/03/2017.
  await page.goto(route + "&fx-date=2017-03-01");
  await expect(page.getByText("O site não tem a cotação de 01/03/2017. Vale a do dia útil anterior com dados, 24/02/2017.")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("não houve cotação");
});

test("Sem data escolhida, vale a cotação mais recente, e o link acompanha as próximas", async ({ page }) => {
  await page.goto(route);
  await expect(page.locator("#fx-date")).toHaveValue(base.dates.at(-1));
  await expect(page.getByText("É a cotação mais recente do site.")).toBeVisible();
  await page.locator("#fx-value").fill("250,00");
  await expect(page).toHaveURL(/fx-value=250/);
  expect(page.url()).not.toContain("fx-date");
  // Um ano digitado pela metade não muda a tela. Ao sair, volta a data em uso.
  await page.locator("#fx-date").fill("0202-12-31");
  await expect(values(page).first()).toBeVisible();
  await page.locator("#fx-value").focus();
  await expect(page.locator("#fx-date")).toHaveValue(base.dates.at(-1));
});

test("Gráfico, tabela e primeira data do histórico", async ({ page }) => {
  await page.goto(route + "&fx-from=JPY&fx-window=all&fx-date=2025-12-31");
  await expect(page.getByRole("heading", { name: "100 ienes em reais" })).toBeVisible();
  const points = await page.locator("main .js-plotly-plot").evaluate(n => [...n.data[0].y]);
  const wanted = base.series[base.codes.JPY].slice(0, base.dates.indexOf("2025-12-31") + 1);
  expect(points).toHaveLength(wanted.length);
  expect(Math.max(...points.map((v, i) => Math.abs(v - 100 * wanted[i])))).toBeLessThan(1e-9);
  await expect(page.locator("main .jobs-table tbody tr")).toHaveCount(7);
  await page.goto(route + "&fx-date=1999-01-04");
  await expect(page.getByText("Sem cotação um ano antes")).toBeVisible();
  await expect(page.locator("main .jobs-table")).toHaveCount(0);
  expect(await page.locator("main").innerText()).not.toMatch(/\b(null|undefined|NaN)\b/);
});

test("Conversor cabe no celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const from of ["USD", "SEK", "BRL"]) {
    await page.goto(route + "&fx-value=1.234.567%2C89&fx-from=" + from + "&fx-to=" + (from === "BRL" ? "JPY" : "BRL"));
    await expect(page.locator("main .jobs-table table")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), from).toBe(true);
    expect(await page.locator("main .jobs-table .table-wrap").evaluate(n => n.scrollWidth - n.clientWidth), from).toBeLessThanOrEqual(0);
  }
});
