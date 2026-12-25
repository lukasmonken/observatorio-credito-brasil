import { test, expect } from "@playwright/test";

const popup = page => page.getByRole("dialog");
const open = (page, id) => page.locator("#" + id + "-button").click();

test("Período é escolhido por ano e mês, sem lista", async ({ page }) => {
  await page.goto("#activity");
  await open(page, "activitystart");
  await expect(popup(page)).toBeVisible();
  await popup(page).getByRole("button", { name: /Escolher outro ano/ }).click();
  await popup(page).getByRole("button", { name: "2018", exact: true }).click();
  await popup(page).getByRole("button", { name: "05/2018" }).click();
  await expect(popup(page)).toHaveCount(0);
  await expect(page.locator("#activitystart")).toHaveValue("2018-05-01");
  await expect(page.locator("#activitystart-button")).toHaveText("05/2018");
  await expect(page.locator("#activitystart-button")).toBeFocused();
  expect(page.url()).toContain("activitystart=2018-05-01");
  await expect(page.locator("#page-status")).toHaveText("Dados atualizados. Início do período · 05/2018");
  await open(page, "activitystart");
  await popup(page).getByRole("button", { name: "Ano anterior" }).click();
  await popup(page).getByRole("button", { name: "12/2017" }).click();
  await expect(page.locator("#activitystart")).toHaveValue("2017-12-01");
});

test("Teclado, Esc, clique fora e meses sem dados", async ({ page }) => {
  await page.goto("#composition?v=1&composition-view=sectors&sector-date=2013-01-01");
  const button = page.locator("#sector-date-button");
  await expect(button).toHaveText("01/2013");
  await button.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowLeft");
  await expect(popup(page).getByRole("button", { name: "12/2012" })).toBeFocused();
  // O histórico começa em fevereiro de 2012.
  await expect(popup(page).getByRole("button", { name: "Sem dados" })).toHaveCount(1);
  await expect(popup(page).getByRole("button", { name: "Ano anterior" })).toBeDisabled();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(page.locator("#sector-date")).toHaveValue("2012-09-01");
  await expect(button).toBeFocused();
  await button.click();
  await page.keyboard.press("Escape");
  await expect(popup(page)).toHaveCount(0);
  await expect(button).toBeFocused();
  await button.click();
  await page.locator("#metadata").click();
  await expect(popup(page)).toHaveCount(0);
  await expect(page.locator("#sector-date")).toHaveValue("2012-09-01");
});

test("Trimestres e anos usam o mesmo calendário", async ({ page }) => {
  await page.goto("#comparison?v=1&comparison-view=world");
  await open(page, "world-date");
  await popup(page).getByRole("button", { name: "2010", exact: true }).click();
  await expect(page.locator("#world-date")).toHaveValue("2010");
  await page.goto("#comparison?v=1&comparison-view=states");
  await open(page, "compare-quarter");
  await popup(page).getByRole("button", { name: "Ano anterior" }).click();
  await expect(popup(page).locator(".month-cell")).toHaveText(["1º tri", "2º tri", "3º tri", "4º tri"]);
  await popup(page).getByText("2º tri").click();
  await expect(page.locator("#compare-quarter-button")).toContainText("2º trimestre de");
});

test("Calendário cabe na tela do celular, em todas as páginas com datas", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const route of ["#overview", "#credit", "#inflation", "#activity", "#labor", "#external", "#fiscal", "#composition", "#ifdata", "#family", "#explorer", "#relations",
    "#comparison?v=1&comparison-view=periods", "#credit?v=1&credit-view=focus", "#inflation?v=1&inflation-view=savings"]) {
    await page.goto(route);
    await expect(page.locator("main > *").first()).toBeAttached();
    for (const id of await page.locator(".month-button:visible").evaluateAll(nodes => nodes.map(n => n.id))) {
      await page.locator("#" + id).click();
      const box = await popup(page).boundingBox();
      expect(box.x, route + " " + id).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(360);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      await page.keyboard.press("Escape");
    }
  }
});
