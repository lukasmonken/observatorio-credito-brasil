import {test,expect} from '@playwright/test';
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
    await menu.getByRole('link',{name:'Instituições financeiras',exact:true}).click();
    await expect(page.locator('.ifdata-cards .value')).toHaveCount(3,{timeout:30000});
    await expect(page.locator('#ifdata-date')).toBeVisible();
    await expect(page.locator('.ifdata-chart .scatterlayer .trace').first()).toBeVisible();
    await expect(page.locator('main .error')).toHaveCount(0);
  }
  await menu.getByRole('link',{name:'Juros e crédito',exact:true}).click();
  await page.locator('#credit-view').selectOption('combined');
  await expect.poll(()=>page.locator('.js-plotly-plot').evaluateAll(nodes=>nodes[0]?.data?.length||0)).toBe(3);
  await expect(page.locator('main .error')).toHaveCount(0);
  expect(errors).toEqual([]);
});
