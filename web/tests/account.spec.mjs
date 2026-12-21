import { test, expect } from "@playwright/test";

async function setup(page) {
  const user = { id: "44e991db-0df4-413e-931d-3cd604afc589", email: "teste@conta.observatorio.invalid" };
  const key = "a".repeat(48);
  let workspace;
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
  return { key, get: () => workspace };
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
  async function enter() {
    await area.getByLabel("Usuário").fill("teste");
    await area.getByLabel("Senha", {exact:true}).fill("frase de teste 3");
    await area.locator("form button").click();
    await expect(area.getByRole("heading",{name:"Minha área"})).toBeVisible();
  }
  await enter();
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
  await enter();
  await area.getByRole("button",{name:"Remover"}).first().click();
  await expect(area).not.toContainText("Minha seleção");
  await area.locator('a[href^="#explorer"]').click();
  await expect(page.locator("#explorer-code")).toHaveValue("432");
});
