import { test, expect } from "@playwright/test";

const pages = ["overview", "credit", "composition", "family", "ifdata", "inflation", "labor", "external", "activity",
  "fiscal", "comparison", "explorer", "relations", "revisions", "dictionary", "quality", "calendar", "calculators", "bulletin"];

async function watch(page) {
  const blocked = [];
  await page.exposeFunction("reportBlocked", text => blocked.push(text));
  await page.addInitScript(() => document.addEventListener("securitypolicyviolation",
    event => window.reportBlocked(`${location.hash} ${event.effectiveDirective} ${event.blockedURI}`)));
  return blocked;
}

test("A política de segurança não bloqueia nenhuma página", async ({ page }) => {
  test.setTimeout(90000);
  const blocked = await watch(page);
  for (const name of pages) {
    await page.goto("about:blank");
    await page.goto("#" + name);
    await expect(page.locator("#page-heading")).toBeVisible();
    await page.waitForLoadState("networkidle");
  }
  expect(blocked).toEqual([]);
});

test("Downloads e login funcionam sob a política de segurança", async ({ page }) => {
  const blocked = await watch(page);
  await page.route(/^https:\/\/[a-z0-9]+\.supabase\.co\//, route => route.fulfill({ status: 400, json: {} }));
  await page.goto("#explorer");
  const panel = page.locator("main .chart-export");
  await panel.getByRole("button", { name: "Baixar gráfico" }).click();
  for (const format of ["png", "svg"]) {
    await panel.locator('[data-export-field="format"]').selectOption(format);
    await expect(panel.locator(".export-dialog")).toHaveAttribute("aria-busy", "false", { timeout: 30000 });
    const pending = page.waitForEvent("download");
    await panel.locator(".export-download").click();
    await pending;
  }
  await page.keyboard.press("Escape");
  for (const name of [/CSV/, /Excel/]) {
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name }).first().click();
    await pending;
  }
  await page.locator("#account-button").click();
  const area = page.getByRole("dialog");
  await area.getByLabel("Usuário").fill("teste");
  await area.getByLabel("Senha", { exact: true }).fill("frase de teste 3");
  const request = page.waitForRequest(/supabase\.co\/auth\/v1\/token/);
  await area.locator("form button").click();
  await request;
  await expect(area.getByRole("status")).toContainText("Confira o usuário");
  expect(blocked).toEqual([]);
});

test("Script injetado e envio para outro endereço são bloqueados", async ({ page }) => {
  const blocked = await watch(page);
  await page.route("https://exemplo.test/**", route => route.fulfill({ status: 200, body: "" }));
  await page.goto("#overview");
  await expect(page.locator("#panorama-code")).toBeVisible();
  const result = await page.evaluate(async () => {
    const script = document.createElement("script");
    script.textContent = "window.injected = true";
    document.body.append(script);
    const image = document.createElement("img");
    image.setAttribute("onerror", "window.injected = true");
    image.src = "data:,";
    document.body.append(image);
    const sent = await fetch("https://exemplo.test/", { mode: "no-cors" }).then(() => true, () => false);
    await new Promise(resolve => setTimeout(resolve, 300));
    return { injected: window.injected === true, sent };
  });
  expect(result).toEqual({ injected: false, sent: false });
  expect(blocked.length).toBeGreaterThanOrEqual(3);
});
