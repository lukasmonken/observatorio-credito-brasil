import { expect, test } from "@playwright/test";

const gone = route => route.fulfill({ status: 404, body: "" });
const home = /\/dist\/(#.*)?$/, alert = page => page.locator("main").getByRole("alert");

// A tela de Inflação também tem cartões. Este campo só existe na tela aberta depois do clique.
const opened = page => page.locator("#direct-group");

// Simula a página de uma publicação anterior: o código que ela pede já saiu do ar e o index aponta para outro.
const newCode = html => html.replace(/(src="assets\/app-)[^"]+/, "$1NOVO.js");
const newData = html => html.replace(/data-[a-f0-9]{16}\.json/, "data-0123456789abcdef.json");
async function publish(page, pattern, change = newCode) {
  let missing = true, loads = 0;
  page.on("load", () => loads++);
  await page.route(pattern, route => missing ? gone(route) : route.continue());
  await page.route(home, async route => {
    // Ao recarregar, a página nova encontra todos os arquivos dela.
    if (route.request().resourceType() === "document") { missing = false; return route.continue(); }
    const response = await route.fetch();
    await route.fulfill({ response, body: change(await response.text()) });
  });
  return () => loads;
}

test("Aba aberta antes de uma publicação se atualiza sozinha e mantém a tela", async ({ page }) => {
  await page.goto("#inflation");
  await expect(page.locator("main .js-plotly-plot").first()).toBeVisible();
  const loads = await publish(page, /\/assets\/(treasury-direct|chunk)[^/]*\.js$/);
  await page.locator(".panel-views").getByRole("link", { name: "Tesouro Direto", exact: true }).click();
  await expect(opened(page)).toBeVisible();
  await expect(page).toHaveURL(/inflation-view=direct/);
  await expect(alert(page)).toHaveCount(0);
  await expect.poll(loads).toBe(1);
});

test("Coleta que troca só os dados também atualiza a aba aberta", async ({ page }) => {
  await page.goto("#inflation");
  await expect(page.locator("main .js-plotly-plot").first()).toBeVisible();
  const loads = await publish(page, /\/extension-[a-f0-9]{16}\.json$/, newData);
  await page.locator(".panel-views").getByRole("link", { name: "Tesouro Direto", exact: true }).click();
  await expect(opened(page)).toBeVisible();
  await expect(alert(page)).toHaveCount(0);
  await expect.poll(loads).toBe(1);
});

for (const [name, start, open, pattern, ready] of [
  ["Histórico de revisões", "#credit", "#revisions", /\/history-[a-f0-9]{16}\.json$/, "text=Última comparação:"],
  ["Inflação por região", "#inflation", "#inflation?v=1&inflation-view=detail", /\/inflation-[a-f0-9]{16}\.json$/, "#ibge-location"],
  ["O que mais subiu", "#credit", "#inflation?v=1&inflation-view=movers", /\/inflation-[a-f0-9]{16}\.json$/, "#movers-date"],
]) test(name + " também se recupera em uma aba antiga e em uma falha de rede", async ({ page }) => {
  await page.goto(start);
  await expect(page.locator("main .js-plotly-plot").first()).toBeVisible();
  let failures = 0;
  await page.route(pattern, route => { failures++; return route.abort(); }, { times: 1 });
  await page.evaluate(hash => { location.hash = hash; }, open);
  await expect(page.locator(ready)).toBeVisible();
  expect(failures).toBe(1);
  await page.goto("about:blank");
  await page.goto(start);
  await expect(page.locator("main .js-plotly-plot").first()).toBeVisible();
  const loads = await publish(page, pattern, newData);
  await page.evaluate(hash => { location.hash = hash; }, open);
  await expect(page.locator(ready)).toBeVisible();
  await expect(alert(page)).toHaveCount(0);
  await expect.poll(loads).toBe(1);
});

test("Falha passageira da rede é repetida sem recarregar nem mostrar erro", async ({ page }) => {
  await page.goto("#inflation");
  await expect(page.locator("main .js-plotly-plot").first()).toBeVisible();
  let loads = 0, failures = 0;
  page.on("load", () => loads++);
  await page.route(/\/extension-[a-f0-9]{16}\.json$/, route => { failures++; return route.abort(); }, { times: 1 });
  await page.locator(".panel-views").getByRole("link", { name: "Tesouro Direto", exact: true }).click();
  await expect(opened(page)).toBeVisible();
  await expect(alert(page)).toHaveCount(0);
  expect([failures, loads]).toEqual([1, 0]);
});

test("Erro que continua mostra a mensagem e não recarrega sem fim", async ({ page }) => {
  await page.goto("#inflation");
  await expect(page.locator("main .js-plotly-plot").first()).toBeVisible();
  let loads = 0;
  page.on("load", () => loads++);
  await page.route(/\/extension-[a-f0-9]{16}\.json$/, gone);
  await page.route(home, async route => {
    if (route.request().resourceType() === "document") return route.continue();
    const response = await route.fetch();
    await route.fulfill({ response, body: newCode(await response.text()) });
  });
  await page.locator(".panel-views").getByRole("link", { name: "Tesouro Direto", exact: true }).click();
  await expect(alert(page)).toContainText("Não foi possível carregar estes dados", { timeout: 15000 });
  expect(loads).toBe(1);
  await page.unroute(/\/extension-[a-f0-9]{16}\.json$/);
  await page.getByRole("button", { name: "Tentar novamente", exact: true }).click();
  await expect(opened(page)).toBeVisible();
});

test("Página guardada no navegador com o código antigo recarrega uma vez", async ({ page }) => {
  let requests = 0;
  await page.route(/\/assets\/app-[^/]*\.js$/, route => ++requests === 1 ? gone(route) : route.continue());
  await page.goto("#credit");
  await expect(page.locator("main .js-plotly-plot").first()).toBeVisible();
  expect(requests).toBe(2);
});
