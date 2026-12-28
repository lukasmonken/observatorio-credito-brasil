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
  "external?v=1&external-view=comex"];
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

test("Calculadoras abre cada ferramenta na tela certa", async ({ page }) => {
  await page.goto("./");
  await page.locator("main").getByRole("link", { name: "Calculadoras" }).click();
  const links = page.locator(".tool-group a");
  await expect(links).toHaveCount(7);
  for (let i = 0; i < 7; i++) {
    const href = await links.nth(i).getAttribute("href"), name = await links.nth(i).textContent();
    await links.nth(i).click();
    await expect(page.locator('.panel-views [aria-current="page"]')).toHaveText(name === "Corrigir um valor" ? "Calculadora" : name);
    await expect(page).toHaveURL(new RegExp(href.split("?")[0]));
    await page.goto("#calculators");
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
