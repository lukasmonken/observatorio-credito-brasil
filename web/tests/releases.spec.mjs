import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { nextReleases } from "../src/releases.js";

const read = file => readFileSync(new URL("../generated/" + file, import.meta.url), "utf8");
const data = JSON.parse(read(JSON.parse(read("site.json")).data));

test("Próximas divulgações resume a primeira data e abre a lista com links", async ({ page }) => {
  // O relógio fica no dia da coleta: o teste não vence com o tempo.
  const today = data.manifest.as_of.slice(0, 10);
  await page.clock.setFixedTime(new Date(today + "T15:00:00-03:00"));
  const items = nextReleases(data, today);
  // A agenda do ano seguinte pode ainda não existir. Sem datas, a seção não aparece.
  const meeting = data.focus.rows.at(-1).meetings.some(([, date, , estimated]) => !estimated && date >= today);
  expect(items.some(i => i.name === "Decisão do Copom")).toBe(meeting);
  await page.goto("#overview");
  const panel = page.locator(".overview-releases");
  await expect(page.locator(".technical-details")).toBeVisible();
  await expect(panel).toHaveCount(items.length ? 1 : 0);
  if (!items.length) return;
  await expect(panel.locator(".change-count")).toContainText(items[0].name);
  await panel.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(panel.locator("li")).toHaveCount(items.length);
  await expect(panel.locator("time").first()).toHaveAttribute("datetime", items[0].date);
  await page.setViewportSize({ width: 320, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await panel.getByRole("link").first().click();
  await expect(page).toHaveURL(new RegExp("#" + items[0].page));
});
