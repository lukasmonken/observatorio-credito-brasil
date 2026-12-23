import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { favoriteReading } from "../src/favorites.js";

async function setup(page, favorites) {
  const user = { id: "44e991db-0df4-413e-931d-3cd604afc589", email: "teste@conta.observatorio.invalid" };
  const key = "a".repeat(48);
  let workspace = favorites && { owner: user.id, version:1, favorites, analyses:[], theme:"dark", csv_profile:"analysis" };
  const calls = [];
  await page.route(/^https:\/\/[a-z0-9]+\.supabase\.co\//, async route => {
    const req = route.request(), path = new URL(req.url()).pathname;
    const body = req.postDataJSON() || {};
    calls.push(path);
    const json = value => route.fulfill({ json: value });
    if (path === "/functions/v1/conta") {
      if (body.action === "recover" && body.key !== key) return route.fulfill({status:400,json:{}});
      return json({ key, login: "teste" });
    }
    if (path === "/auth/v1/token")
      return json({ user, token_type:"bearer", access_token:"teste", refresh_token:"fixture", expires_in:3600 });
    if (path === "/auth/v1/logout") return route.fulfill({ status:204 });
    if (path === "/rest/v1/workspace") {
      if (req.method() !== "GET") workspace = {
        owner: user.id, version:1, favorites:[], analyses:[], theme:"auto", csv_profile:"excel", ...workspace, ...body,
      };
      return json(workspace ? [workspace] : []);
    }
    return route.abort();
  });
  await page.goto("#external");
  await expect(page.locator("#external-code")).toBeVisible();
  expect(calls).toHaveLength(0);
  await page.locator("#account-button").click();
  return { key, calls, get: () => workspace };
}
async function enter(area) {
  await area.getByLabel("Usuário").fill("teste");
  await area.getByLabel("Senha", {exact:true}).fill("frase de teste 3");
  await area.locator("form button").click();
  await expect(area.getByRole("heading",{name:"Minha área"})).toBeVisible();
  await expect(area.getByRole("heading",{name:"Indicadores favoritos"})).toBeVisible();
}
test("Conta · cadastro e recuperação não colocam chaves na URL nem no armazenamento", async ({page}) => {
  const { key } = await setup(page);
  const area = page.getByRole("dialog");
  await area.getByRole("button", {name:"Criar conta"}).click();
  await area.getByLabel("Usuário").fill("teste");
  await area.getByLabel("Senha", {exact:true}).fill("frase de teste 1");
  await area.locator("form button").click();
  await expect(area.getByLabel("Nova chave de recuperação")).toHaveValue(key);
  await area.getByRole("button",{name:/Guardei/}).click();
  await area.getByText("Esqueci a senha").click();
  await area.getByLabel("Chave de recuperação").fill(key);
  await area.getByLabel("Nova senha").fill("frase de teste 2");
  await area.locator("form button").click();
  await expect(area.getByRole("heading",{name:"Senha redefinida"})).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify([location.href, localStorage, sessionStorage]))).not.toContain(key);
});
test("Conta · filtros, favoritos e preferências voltam só com a sessão", async ({page}) => {
  const db = await setup(page), area = page.getByRole("dialog");
  await enter(area);
  await expect(area).toContainText("Adicione indicadores");
  await area.getByLabel("Nome da análise").fill("Minha seleção");
  await area.getByText("Salvar análise").click();
  await expect(area.getByRole("link",{name:"Minha seleção"})).toBeVisible();
  expect(db.get().analyses[0].hash).toBe(new URL(page.url()).hash);
  await area.getByLabel("Indicador favorito").selectOption("432");
  await area.getByText("Adicionar",{exact:true}).click();
  await expect(area.locator('a[href^="#explorer"]')).toBeVisible();
  expect(db.get().favorites).toEqual([432]);
  await area.getByText("Usar estas preferências ao entrar").click();
  await expect.poll(() => db.get().theme).toBe("light");
  await area.getByText("Sair", {exact:true}).click();
  await expect(area).not.toBeVisible();
  await page.locator("#account-button").click();
  await expect(area).not.toContainText("Minha seleção");
  await enter(area);
  await area.getByRole("button",{name:"Remover", exact:true}).click();
  await expect(area).not.toContainText("Minha seleção");
  await area.locator('a[href^="#explorer"]').click();
  await expect(page.locator("#explorer-code")).toHaveValue("432");
});

test("Favoritos usam a publicação carregada, mantêm a sessão privada e distinguem PF e PJ", async ({page}) => {
  const read = file => JSON.parse(readFileSync(new URL("../generated/" + file, import.meta.url), "utf8"));
  const { rows } = read(read("site.json").data);
  const latest = code => rows.findLast(r => r.code === code && Number.isFinite(r.original));
  const format = (n, digits = 2) => n.toLocaleString("pt-BR", {
    maximumFractionDigits: digits, minimumFractionDigits: digits,
  }).replace("-", "−");
  const codes = [432, 21084, 433, 24369, 3698, 22109, 20581, 20553, 999999];
  const db = await setup(page, codes);
  const area = page.getByRole("dialog");
  await enter(area);
  const panel = area.getByRole("region", {name:"Indicadores favoritos"});
  const cards = panel.getByRole("article");
  const before = db.calls.length;
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(cards).toHaveCount(6);
  await expect(cards.nth(0)).toContainText(format(latest(432).original) + "% a.a.");
  await expect(cards.nth(0)).toContainText(latest(432).reference_period);
  await expect(cards.nth(1)).toContainText(format(latest(21084).diff_pp) + " p.p.");
  await expect(cards.nth(2)).toContainText(format(latest(433).original) + "% a.m.");
  await expect(cards.nth(3)).toContainText(format(latest(24369).diff12_pp) + " p.p.");
  await expect(cards.nth(4)).toContainText("R$ " + format(latest(3698).original, 4));
  await expect(cards.nth(5)).toContainText(format(latest(22109).qoq_pct) + "%");
  await expect(cards.nth(5)).toContainText(/º trimestre de \d{4}/);
  await panel.getByRole("button", {name:"Próxima"}).click();
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(0)).toContainText("Veículos (PF)");
  await expect(cards.nth(1)).toContainText("Veículos (PJ)");
  await expect(cards.last()).toContainText("Indicador indisponível");
  await expect(cards.last().getByRole("link")).toHaveCount(0);
  expect(db.calls).toHaveLength(before);
  await page.setViewportSize({width: 360, height: 810});
  expect(await area.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await cards.last().getByRole("button", {name:/Remover dos favoritos/}).click();
  await expect.poll(() => db.get().favorites).toEqual(codes.slice(0, -1));
  await area.getByRole("button", {name:"Sair"}).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.locator(".favorite-card")).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify([location.href, localStorage, sessionStorage]))).not.toContain("21084");
});

test("Favoritos respeitam a janela de comparação, ausências, mudança contábil e saldos negativos", () => {
  const rate = {code:21084, unit:"%", measure_type:"rate"};
  const months = [
    {date:"2024-12-01", original:5},
    {date:"2025-01-01", original:6, diff_pp:1},
    {date:"2025-02-01", original:null},
  ];
  expect(favoriteReading(rate, months)).toEqual({value:"6,00%", period:"01/2025"});
  expect(favoriteReading(rate, [months.at(-1)])).toBeNull();
  expect(favoriteReading(rate, [...months, {date:"2025-03-01", original:7, diff_pp:1}]).change).toBeUndefined();
  const balance = {unit:"US$ milhões", measure_type:"balance"};
  const change = favoriteReading(balance, [
    {date:"2026-01-01", original:-50}, {date:"2026-02-01", original:40},
  ]).change;
  expect(change).toBe("+US$ 90,0 mi");
  expect(change).not.toContain("%");
  const rolling = {...rate, code:24369, reference_period:"trimestre móvel"};
  const reading = favoriteReading(rolling, [
    {date:"2024-11-01", original:5}, {date:"2025-10-01", original:5},
    {date:"2025-11-01", original:4.8, diff12_pp:-0.2},
  ]);
  expect(reading.period).toBe("09/2025–11/2025");
  expect(reading.baseline).toBe("09/2024–11/2024");
  expect(reading.change).toBe("−0,20 p.p.");
});
