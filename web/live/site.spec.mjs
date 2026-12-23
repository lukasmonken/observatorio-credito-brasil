import {test,expect} from '@playwright/test';
// O monitor pode rodar antes do deploy. No menu novo, a página fica dentro de uma seção fechada.
async function openPage(menu, section, name) {
  const link = menu.getByRole('link',{name,exact:true});
  if (!(await link.isVisible())) await menu.getByRole('button',{name:section,exact:true}).click();
  await link.click();
}
test('Publicação carrega dados e renderiza gráficos no navegador',async({page})=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('',{waitUntil:'domcontentloaded'});
  // O push pode iniciar o monitor antes de o Pages publicar a nova página inicial.
  const menu = page.getByRole('navigation');
  if (process.env.GITHUB_EVENT_NAME === 'push') {
    await menu.getByRole('link',{name:'Visão geral',exact:true}).click();
  } else {
    await expect(menu.locator('[aria-current="page"]')).toHaveAttribute('href','#overview');
    await expect(page.locator('.overview-kpis .kpi')).toHaveCount(9);
    await expect(page.locator('#panorama-code')).toBeVisible();
    await expect(page.locator('.js-plotly-plot')).toHaveCount(3);
    await expect(page.locator('.scatterlayer .trace')).toHaveCount(3);
  }
  await expect(page.locator('main h2')).toHaveText('Visão geral');
  await expect(page.locator('.overview-kpis .kpi .value').first()).toBeVisible();
  await expect(page.locator('.overview-chart .scatterlayer .trace')).toHaveCount(2);
  await expect(page.locator('.overview-chart .scatterlayer .trace').first()).toBeVisible();
  await expect(page.locator('main .error')).toHaveCount(0);
  if (process.env.GITHUB_EVENT_NAME !== 'push') {
    await openPage(menu,'Crédito','Instituições financeiras');
    await expect(page.locator('.ifdata-cards .value')).toHaveCount(3,{timeout:30000});
    await expect(page.locator('#ifdata-date')).toBeVisible();
    await expect(page.locator('.ifdata-chart .scatterlayer .trace').first()).toBeVisible();
    await expect(page.locator('main .error')).toHaveCount(0);
  }
  await openPage(menu,'Crédito','Juros e crédito');
  await page.locator('#credit-view').selectOption('combined');
  await expect.poll(()=>page.locator('.js-plotly-plot').evaluateAll(nodes=>nodes[0]?.data?.length||0)).toBe(3);
  await expect(page.locator('main .error')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("Abas complementares e entrada da área pessoal carregam em produção", async ({page}) => {
  test.skip(process.env.GITHUB_EVENT_NAME === "push", "O deploy pode estar em andamento.");
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  for (const [route, selector] of [
    ["#explorer?v=1&explorer-code=432", ".history-context summary"],
    ["#comparison?v=1&comparison-view=money", "#money-code"],
    ["#comparison?v=1&comparison-view=periods", "#period-code"],
    ["#credit?v=1&credit-view=focus-actual", "#actual-indicator"],
    ["#activity?v=1&activity-view=housing", "#housing-topic"],
    ["#external?v=1&external-view=comex", "#comex-product"],
    ["#composition?v=1&composition-view=detail", "#detail-segment"],
    ["#inflation?v=1&inflation-view=detail&ibge-index=7060&ibge-location=3501&ibge-level=4", "#ibge-level"],
  ]) {
    await page.goto(route, {waitUntil:"domcontentloaded"});
    await expect(page.locator(selector)).toBeVisible({timeout:15000});
    await expect(page.locator("main .js-plotly-plot").first()).toBeVisible({timeout:10000});
    await expect(page.locator("main .error")).toHaveCount(0);
  }
  await expect(page.locator("#ibge-level")).toHaveValue("4");
  await expect.poll(() => page.locator("#ibge-month option").count()).toBeGreaterThanOrEqual(36);
  // Apenas o formulário público, sem credenciais nem contas de monitoramento.
  await page.getByRole("button", {name:"Entrar", exact:true}).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Usuário")).toBeVisible({timeout:10000});
  await expect(dialog.getByLabel("Senha", {exact:true})).toHaveAttribute("type", "password");
  await dialog.getByRole("button", {name:"Fechar"}).click();
  await expect(dialog).not.toBeVisible();
  expect(errors).toEqual([]);
});
