import { test, expect } from "@playwright/test";

for (const [name, route] of Object.entries({ "Juros e crédito": "credit", "Juros por modalidade": "composition?v=1&composition-view=detail", "Emprego com carteira": "labor?v=1&labor-view=jobs", Pix: "activity?v=1&activity-view=pix", "Câmbio e comércio": "external" }))
  test("Médias por período: " + name, async ({ page }) => {
    await page.goto("#" + route);
    const section = page.locator(".period-averages");
    await expect(section.getByRole("heading", { name: /^Médias por período · até \d{2}\/\d{4}$/ })).toBeVisible();
    await expect(section.locator("thead th")).toHaveCount(5);
    expect(await section.locator("tbody").innerText()).toMatch(/\d/);
    expect(await section.innerText()).not.toMatch(/null|undefined|NaN/);
  });
