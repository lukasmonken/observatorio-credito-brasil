import { expect, test } from "@playwright/test";

test("Dicionário mostra origem, período e interpretação próprios da série", async ({ page }) => {
  await page.goto("#dictionary?v=1&dictionary-code=20539");
  const choose = code => page.locator("#dictionary-code").selectOption(String(code));
  const row = name => page.locator("main table").first().getByRole("row")
    .filter({ has: page.getByRole("cell", { name, exact: true }) });
  const value = name => row(name).getByRole("cell").last();
  const reading = page.locator(".indicator-reading");
  const study = page.getByRole("link", { name: /Estudo do Banco Central sobre a mudança/ });
  await expect(value("Produtor")).toHaveText("Banco Central do Brasil");
  await expect(value("Unidade no painel")).toHaveText("R$ milhões");
  await expect(value("Unidade nos metadados oficiais")).toHaveText("Unidades monetárias correntes");
  await expect(value("Mês-base dos valores reais")).toHaveText(/^\d{2}\/\d{4}$/);
  await expect(study).toHaveCount(0);
  for (const code of [21082, 21083, 21084]) {
    await choose(code);
    await expect(study).toHaveAttribute("href", /^https:\/\/www\.bcb\.gov\.br\//);
    await expect(reading).toContainText("90 dias");
  }
  await choose(189);
  await expect(study).toHaveCount(0);
  await expect(value("Produtor")).toHaveText("FGV IBRE");
  await expect(value("Distribuidor")).toHaveText("BCB/SGS");
  await expect(row("Mês-base dos valores reais")).toHaveCount(0);
  await expect(reading).not.toContainText("IPCA");
  await choose(22099);
  await expect(value("Produtor")).toHaveText("IBGE");
  await expect(value("Tratamento temporal")).toContainText("trimestre inteiro");
  await expect(value("Período com valores na base")).toContainText("º tri/");
  await expect(reading).not.toContainText("IBC-Br");
  await choose(24382);
  await expect(value("Periodicidade no painel")).toContainText("trimestre móvel");
  await expect(value("Mês-base dos valores reais")).toHaveText(/^\d{2}\/\d{4}$/);
  await choose(3546);
  await expect(reading).toContainText("reservas internacionais");
  await expect(row("Mês-base dos valores reais")).toHaveCount(0);
});
