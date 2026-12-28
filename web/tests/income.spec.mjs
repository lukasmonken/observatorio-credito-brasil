import { test, expect } from "@playwright/test";

test("Renda mensal: valor, renda, períodos e avisos", async ({ page }) => {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("#inflation?v=1&inflation-view=direct");
  await expect(page.getByRole("heading", { name: "Inflação implícita nos prefixados" })).toBeVisible();
  await page.getByRole("link", { name: "Montar uma renda mensal por muitos anos" }).click();
  const main = page.locator("main"), values = main.locator(".kpi .value");
  await expect(values.nth(1)).toHaveText("R$ 1.000,00");
  const cost = await values.first().textContent();
  await page.locator("#income-age").fill("35");
  await page.locator("#income-age").press("Tab");
  await expect(main.getByText(/^Dos \d+ aos \d+ anos de idade$/)).toBeVisible();
  // O caminho inverso, com o valor calculado, devolve a mesma renda.
  await page.locator("#income-mode").selectOption("income");
  await page.locator("#income-value").fill(cost.replace(/[^\d.,]/g, ""));
  await page.locator("#income-value").press("Tab");
  await expect(values.nth(1)).toHaveText("R$ 1.000,00");
  await expect(main.getByText("Não é uma renda vitalícia.")).toBeVisible();
  await main.getByText("Ver ano a ano").click();
  await expect(main.locator(".js-plotly-plot")).toBeVisible();
  // Todos os inícios e fins funcionam sem erro.
  for (const from of await page.locator("#income-from option").evaluateAll(list => list.map(o => o.value).filter((_, i) => i % 5 === 0))) {
    await page.locator("#income-from").selectOption(from);
    await page.locator("#income-until").selectOption(from);
    await expect(values).toHaveCount(3);
    await page.locator("#income-plan").selectOption("even");
    await expect(values).toHaveCount(3);
    expect(await main.innerText()).not.toMatch(/\b(null|undefined|NaN|Infinity)\b/);
  }
  expect(errors).toEqual([]);
});

test("Renda alta avisa da custódia, e valores inválidos são recusados", async ({ page }) => {
  await page.goto("#calculators?v=1&calculators-view=income&income-value=50.000%2C00");
  await expect(page.getByText("Sobre o que passa disso, a B3 cobra custódia")).toBeVisible();
  await page.locator("#income-age").fill("200");
  await page.locator("#income-age").press("Tab");
  await expect(page.getByText("Informe a idade em anos completos")).toBeVisible();
});

test("Prefixado mostra a inflação implícita na simulação", async ({ page }) => {
  await page.goto("#calculators?v=1&calculators-view=bonds");
  await page.locator("#bonds-title").selectOption({ label: await page.locator("#bonds-title option", { hasText: "Prefixado" }).last().textContent() });
  await expect(page.getByText(/^Inflação implícita: \d+,\d{2}% ao ano\./)).toBeVisible();
});

test("Guardar por mês: ida e volta, prazo menor pede mais e o ano-limite acompanha o início", async ({ page }) => {
  await page.goto("#calculators?v=1&calculators-view=income&income-mode=save");
  const main = page.locator("main"), values = main.locator(".kpi .value"), read = async () => Number((await values.first().textContent()).replace(/[^\d,]/g, "").replace(",", "."));
  await expect(main.getByText(/^São \d+ depósitos, um por mês/)).toBeVisible();
  const long = await read(), text = (await values.first().textContent()).replace(/[^\d.,]/g, "");
  const years = await page.locator("#income-stop option").evaluateAll(list => list.map(o => o.value));
  await page.locator("#income-stop").selectOption(years.at(-1));
  await expect.poll(read).toBeGreaterThan(long);
  await page.locator("#income-stop").selectOption(years[0]);
  await page.locator("#income-mode").selectOption("saved");
  await page.locator("#income-value").fill(text);
  await page.locator("#income-value").press("Tab");
  await expect(values.nth(1)).toHaveText("R$ 1.000,00");
});
