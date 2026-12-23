import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const read = file => readFileSync(new URL("../generated/" + file, import.meta.url), "utf8");
const data = JSON.parse(read(JSON.parse(read("site.json")).data));
const shift = (date, months) => {
  const [year, month] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 10);
};
const group = page => page.getByRole("group", { name: "Atalhos de período" });

for (const [route, prefix] of Object.entries({
  "#credit": "credit", "#composition": "composition", "#activity": "activity", "#fiscal": "fiscal",
  "#external": "external", "#labor": "labor", "#inflation": "inflation", "#comparison": "comparison",
  "#family": "family", "#explorer": "explorer", "#relations": "relations",
  "#fiscal?v=1&fiscal-view=tesouro": "treasury", "#credit?v=1&credit-view=focus": "focus",
  "#credit?v=1&credit-view=focus-actual": "actual", "#credit?v=1&credit-view=concessions": "concessions",
  "#comparison?v=1&comparison-view=money": "money",
})) test("Atalhos mudam o período e mantêm o foco · " + prefix, async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(route);
  const start = page.locator(`#${prefix}start`), end = page.locator(`#${prefix}end`);
  await expect(start).toBeVisible();
  const options = await start.locator("option").evaluateAll(nodes => nodes.map(n => n.value).sort());
  const button = page.locator(`#${prefix}-range-5`);
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect(button).toBeFocused();
  const last = options.at(-1);
  await expect(end).toHaveValue(last);
  await expect(start).toHaveValue(options.find(d => d.slice(0, 7) >= shift(last, -59).slice(0, 7)));
  await expect(page.locator("main .js-plotly-plot").first()).toBeVisible();
  await page.locator(`#${prefix}-range-all`).click();
  await expect(start).toHaveValue(options[0]);
  await expect(end).toHaveValue(last);
  await expect(group(page).locator('[aria-pressed="true"]')).toHaveText("Tudo");
  expect(errors).toEqual([]);
});

test("O atalho recorta o gráfico, vai no link e se apaga com outra data", async ({ page, context }) => {
  await page.goto("#explorer?v=1&explorer-code=20539");
  await group(page).getByRole("button", { name: "1 ano", exact: true }).click();
  const dates = data.rows.filter(r => r.code === 20539).map(r => r.date).slice(-12);
  const plotted = target => target.locator("main .js-plotly-plot").first()
    .evaluate(n => n.data[0].x.map(d => String(d).slice(0, 10)));
  await expect.poll(() => plotted(page)).toEqual(dates);
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(group(other).getByRole("button", { name: "1 ano", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => plotted(other)).toEqual(dates);
  await page.locator("#explorerstart").selectOption(dates[3]);
  await expect(group(page).locator('[aria-pressed="true"]')).toHaveCount(0);
});

test("Atalhos cabem no celular com área de toque confortável", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  for (const route of ["#credit", "#relations", "#comparison?v=1&comparison-view=money", "#labor"]) {
    await page.goto(route);
    const buttons = group(page).getByRole("button");
    await expect(buttons.last()).toBeVisible();
    for (const box of await buttons.evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()))) {
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.right).toBeLessThanOrEqual(320);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  }
});
