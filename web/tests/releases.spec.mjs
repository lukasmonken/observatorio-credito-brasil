import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { allReleases, nextReleases } from "../src/releases.js";

const read = file => readFileSync(new URL("../generated/" + file, import.meta.url), "utf8");
const data = JSON.parse(read(JSON.parse(read("site.json")).data));

test("Próximas divulgações resume a primeira data e abre a lista com links", async ({ page }) => {
  // O relógio fica no dia da coleta: o teste não vence com o tempo.
  const today = data.manifest.as_of.slice(0, 10);
  await page.clock.setFixedTime(new Date(today + "T15:00:00-03:00"));
  const all = nextReleases(data, today), items = all.slice(0, 6);
  // A agenda do ano seguinte pode ainda não existir. Sem datas, a seção não aparece.
  const meeting = data.focus.rows.at(-1).meetings.some(([, date, , estimated]) => !estimated && date >= today);
  expect(all.some(i => i.name === "Decisão do Copom")).toBe(meeting);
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

test("Calendário filtra por assunto e período e gera o arquivo de agenda", async ({ page }) => {
  const today = data.manifest.as_of.slice(0, 10);
  await page.clock.setFixedTime(new Date(today + "T15:00:00-03:00"));
  await page.goto("#calendar?v=1&calendar-window=12");
  const all = allReleases(data, today), rows = page.locator(".calendar-list li");
  const limit = Number(today.slice(0, 4)) + 1 + today.slice(4);
  const within = all.filter(i => i.date <= limit);
  expect(within.length).toBeGreaterThan(5);
  await expect(rows).toHaveCount(within.length);
  await expect(rows.first().locator("time")).toHaveAttribute("datetime", within[0].date);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Adicionar à minha agenda · ICS" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("calendario-economico.ics");
  expect(readFileSync(await file.path(), "utf8").match(/BEGIN:VEVENT/g)).toHaveLength(within.length);
  await page.locator("#calendar-topic").selectOption("inflation");
  await expect(rows).toHaveCount(within.filter(i => i.topic === "inflation").length);
  await expect(page).toHaveURL(/calendar-topic=inflation/);
});

test("Calendário sem datas orienta em vez de ficar vazio", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2040-01-10T15:00:00-03:00"));
  await page.goto("#calendar");
  await expect(page.locator("main .message")).toContainText("ainda não informaram datas");
  await expect(page.getByRole("button", { name: /ICS/ })).toHaveCount(0);
});
