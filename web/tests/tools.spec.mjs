import { test, expect } from "@playwright/test";

const trim = list => list.map(({ name, x, y }) => {
  const keep = y.map((v, i) => i).filter(i => Number.isFinite(y[i]));
  return { name, x: keep.map(i => String(x[i])), y: keep.map(i => Math.round(y[i] * 1e8) / 1e8) };
});
const traces = plot => plot.evaluate(n => n.data.map(t => ({ name: t.name, x: [...t.x], y: [...t.y] })));

const panels = ["composition?v=1&composition-view=detail", "composition?v=1&composition-view=states&states-place=BA&states-metric=default",
  "composition?v=1&composition-view=states&states-date=2024-06-01", "composition?v=1&composition-view=sectors&sector-metric=real",
  "activity?v=1&activity-view=housing", "activity?v=1&activity-view=housing&housing-topic=incc", "activity?v=1&activity-view=housing&housing-topic=loans",
  "labor?v=1&labor-view=jobs", "labor?v=1&labor-view=informality", "comparison?v=1&comparison-view=states&compare-a=CE",
  "comparison?v=1&comparison-view=portrait&portrait-state=BA&portrait-metric=default_pf", "comparison?v=1&comparison-view=world&world-a=JPN",
  "external?v=1&external-view=comex", "fiscal?v=1&fiscal-view=contas&accounts-open=4.4.1.2&accounts-price=nominal"];
for (const hash of panels) test("Gráfico incorporado repete a tela · " + hash, async ({ page, context }) => {
  await page.goto("#" + hash);
  const buttons = page.getByRole("button", { name: "Incorporar" });
  await expect(buttons.first()).toBeVisible();
  const embed = await context.newPage(), errors = [];
  embed.on("pageerror", e => errors.push(e.message));
  const total = await page.locator("main .chart").count();
  await expect(buttons).toHaveCount(total);
  for (let i = 0; i < total; i++) {
    await buttons.nth(i).click();
    const code = await page.locator("#embed-code").inputValue();
    await embed.goto(code.match(/src="([^"]+)"/)[1].replaceAll("&amp;", "&"));
    await embed.reload();
    await expect(embed.locator(".js-plotly-plot")).toBeVisible();
    expect(trim(await traces(embed.locator(".js-plotly-plot")))).toEqual(trim(await traces(page.locator("main .js-plotly-plot").nth(i))));
    await expect(embed.locator("footer")).toContainText("Fonte: ");
    if (hash.includes("states-date")) expect(code).toContain("states-date=2024-06-01");
    else expect(code).not.toMatch(/-(date|quarter|reference|end)=/);
    await page.getByRole("dialog").getByRole("button", { name: "Fechar" }).click();
  }
  expect(errors).toEqual([]);
});

test("Janela de aba complementar troca o período e o fundo na prévia", async ({ page }) => {
  await page.goto("#comparison?v=1&comparison-view=portrait&portrait-state=BA");
  await page.getByRole("button", { name: "Incorporar" }).click();
  const frame = page.frameLocator(".embed-frame"), plot = frame.locator(".js-plotly-plot");
  await expect(plot).toBeVisible();
  const full = await plot.evaluate(n => n.data[0].x.length);
  await page.getByRole("dialog").getByLabel("Período").selectOption("5");
  await page.getByRole("dialog").getByLabel("Fundo").selectOption("dark");
  await expect(frame.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(plot).toBeVisible();
  expect(await plot.evaluate(n => n.data[0].x.length)).toBeLessThan(full);
  await expect(page.locator("#embed-code")).toHaveValue(/embed\.html\?anos=5&amp;tema=escuro#comparison/);
});

test("Simulações não têm botão Incorporar e endereço de simulação é recusado", async ({ page }) => {
  await page.goto("#ifdata?v=1&ifdata-view=loan");
  await expect(page.getByRole("button", { name: "Baixar gráfico" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Incorporar" })).toHaveCount(0);
  await page.goto("embed.html#ifdata?v=1&ifdata-view=loan");
  await expect(page.getByText("Não foi possível abrir este gráfico.")).toBeVisible();
});

test("Calculadoras abre cada ferramenta na própria página", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("./");
  await page.locator("main").getByRole("link", { name: "Calculadoras" }).click();
  const links = page.locator(".tool-group a");
  await expect(links).toHaveCount(17);
  const names = await links.allTextContents();
  for (const name of names) {
    await page.locator(".tool-group").getByRole("link", { name, exact: true }).click();
    await expect(page.locator("#calculators-view option:checked")).toHaveText(name);
    await expect(page).toHaveTitle(name + " · Observatório Econômico do Brasil");
    await expect(page.locator("main .kpi").first()).toBeVisible();
    expect(await page.locator("main").innerText()).not.toMatch(/\b(null|undefined|NaN)\b/);
    await expect(page.getByRole("button", { name: "Incorporar" })).toHaveCount(0);
    await page.getByRole("link", { name: "Todas as calculadoras" }).click();
    await expect(links).toHaveCount(17);
  }
  expect(errors).toEqual([]);
});

test("Trocar de calculadora pelo seletor, compartilhar e voltar ao menu", async ({ page }) => {
  await page.goto("#calculators?v=1&calculators-view=debt&debt-value=1.000%2C00&debt-payment=600%2C00&debt-rate=10%2C00");
  const kpis = page.locator("main .kpi .value");
  await expect(kpis).toHaveText(["2 meses", "R$ 150,00", "R$ 2.000,00"]);
  await page.locator("#debt-type").selectOption("overdraft");
  await expect(page.getByText("O limite legal do cheque especial é de 8% ao mês")).toBeVisible();
  await page.locator("#debt-payment").fill("50,00");
  await expect(kpis.first()).toHaveText("Não quita");
  await page.locator("#debt-value").fill("abc");
  await expect(page.getByText("Informe a dívida e o pagamento em reais")).toBeVisible();
  await page.locator("#calculators-view").selectOption("switch");
  await page.locator("#switch-offer").fill("4,00");
  await expect(page.getByRole("heading", { name: "A troca não compensa" })).toBeVisible();
  await page.locator("#switch-offer").fill("2,00");
  await expect(page.getByRole("heading", { name: "A troca compensa" })).toBeVisible();
  await expect(page).toHaveURL(/calculators-view=switch.*switch-offer=2%2C00/);
  expect(page.url()).not.toContain("debt-");
  await page.locator('nav a[data-page="calculators"]').click();
  await expect(page.locator(".tool-group a")).toHaveCount(17);
});

test("Dívida que demora décadas não aparece como impossível de quitar", async ({ page }) => {
  // No cartão, os juros param no valor da dívida: 6.000 ÷ 5 = 1.200 meses.
  await page.goto("#calculators?v=1&calculators-view=debt&debt-value=3.000%2C00&debt-payment=5%2C00");
  const main = page.locator("main"), kpis = main.locator(".kpi .value");
  await expect(kpis.first()).toHaveText("Mais de 50 anos");
  await expect(main).toContainText("Para quitar em 12 meses, seria preciso pagar cerca de");
  for (const text of ["Não quita", "não cobre os juros", "não termina"]) await expect(main).not.toContainText(text);
  // Sem teto, um pagamento menor que os juros nunca acaba com a dívida.
  await page.locator("#debt-type").selectOption("overdraft");
  await expect(kpis.first()).toHaveText("Não quita");
  await expect(main).toContainText("O pagamento não cobre os juros");
});

test("Calculadoras novas aparecem também nas abas dos temas", async ({ page }) => {
  for (const [route, view, name] of [["ifdata", "debt", "Dívida no cartão ou cheque"], ["ifdata", "switch", "Trocar a dívida de banco"],
    ["labor", "salary", "Salário e inflação"], ["activity", "rent", "Reajuste de aluguel"], ["inflation", "basket", "Minha inflação"]]) {
    await page.goto("#" + route + "?v=1&" + route + "-view=" + view);
    await expect(page.locator('.panel-views [aria-current="page"]')).toHaveText(name);
    await expect(page.locator("main .kpi").first()).toBeVisible();
  }
});

test("Salário, aluguel, compra, reserva e inflação pessoal respondem ao que é digitado", async ({ page }) => {
  await page.goto("#calculators?v=1&calculators-view=salary&salary-before=1.000%2C00&salary-now=2.000%2C00&salarystart=2024-01-01&salaryend=2024-12-01&salary-index=433");
  await expect(page.getByRole("heading", { name: "O salário subiu mais que a inflação" })).toBeVisible();
  await expect(page.locator("main .kpi .value").nth(1)).toHaveText("R$ 1.048,31");
  await page.goto("#calculators?v=1&calculators-view=rent&rent-value=1.000%2C00&rent-index=189&rent-month=2024-01-01&rent-asked=1.000%2C00");
  await expect(page.getByText("O índice caiu no período.")).toBeVisible();
  await expect(page.locator("main .kpi small").nth(2)).toContainText("acima do índice");
  await page.goto("#calculators?v=1&calculators-view=cash&cash-price=1.000%2C00&cash-total=1.000%2C00&cash-count=10");
  await expect(page.getByRole("heading", { name: "Parcelar e deixar o dinheiro rendendo sai mais barato" })).toBeVisible();
  await page.goto("#calculators?v=1&calculators-view=reserve&reserve-spend=1.000%2C00&reserve-cover=3&reserve-initial=3.000%2C00&reserve-deposit=100%2C00");
  await expect(page.locator("main .kpi .value")).toHaveText(["R$ 3.000,00", "R$ 0,00", "Já tem"]);
  await page.goto("#calculators?v=1&calculators-view=basket");
  for (const key of ["housing", "goods", "clothes", "transport", "health", "personal", "school", "phone"]) await page.locator("#basket-" + key).fill("");
  await expect(page.locator("main .jobs-table tbody tr")).toHaveCount(1);
  await page.reload();
  await expect(page.locator("main .jobs-table tbody tr")).toHaveCount(1);
  await page.locator("#basket-food").fill("");
  await expect(page.getByText("Informe o gasto em pelo menos um grupo.")).toBeVisible();
});

test("Calculadoras novas cabem na tela do celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const view of ["income", "bonds", "debt", "switch", "cash", "reserve", "salary", "rent", "basket"]) {
    await page.goto("#calculators?v=1&calculators-view=" + view);
    await expect(page.locator("main .jobs-table table").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), view).toBe(true);
    // A 375 px, a tabela principal aparece inteira.
    await page.setViewportSize({ width: 375, height: 800 });
    expect(await page.locator("main .jobs-table .table-wrap").first().evaluate(n => n.scrollWidth - n.clientWidth), view).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 360, height: 800 });
  }
});

test("Boletim troca de edição e o PDF existe", async ({ page }) => {
  await page.goto("#bulletin");
  const link = page.getByRole("link", { name: "Baixar boletim · PDF" });
  await expect(link).toHaveAttribute("href", /boletim-\d{4}-\d{2}\.pdf$/);
  await expect(page.locator("main .kpi")).toHaveCount(4);
  const months = await page.locator("#bulletin-month option").evaluateAll(list => list.map(o => o.value));
  expect(months).toHaveLength(12);
  for (const month of months) {
    const response = await page.request.get("boletim/boletim-" + month.slice(0, 7) + ".pdf");
    expect(response.status(), month).toBe(200);
    const text = (await response.body()).toString("latin1");
    expect(text.startsWith("%PDF-")).toBe(true);
    expect(text).toMatch(/\/Type \/Pages\s*\/Count 2\b/);
  }
  await page.locator("#bulletin-month").evaluate((node, value) => { node.value = value; node.dispatchEvent(new Event("change", { bubbles: true })); }, months[3]);
  await expect(link).toHaveAttribute("href", "./boletim/boletim-" + months[3].slice(0, 7) + ".pdf");
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByText("Ver todos os números").click();
  await expect(page.locator(".bulletin-group")).toHaveCount(8);
  expect(await page.locator(".bulletin-group .table-wrap").evaluateAll(list => list.map(n => n.scrollWidth - n.clientWidth))).toEqual(Array(8).fill(0));
});
