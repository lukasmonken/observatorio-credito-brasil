// Abre a seção do menu antes de clicar, quando a página pedida ainda não está à vista.
const sections = {
  "Economia": ["Inflação", "Crescimento e atividade", "Trabalho e renda", "Setor externo e câmbio", "Contas públicas"],
  "Crédito": ["Juros e crédito", "Composição do crédito", "Famílias e inadimplência", "Instituições financeiras"],
  "Análises": ["Comparações", "Explorador de indicadores", "Relações e defasagens"],
  "Sobre": ["Fontes e qualidade", "Dicionário e metodologia", "Histórico de revisões"],
};
export async function openPage(page, name) {
  const menu = page.getByRole("navigation", { name: "Navegação principal" });
  const link = menu.getByRole("link", { name, exact: true });
  if (!(await link.isVisible())) {
    const [section] = Object.entries(sections).find(([, names]) => names.includes(name));
    await menu.getByRole("button", { name: section, exact: true }).click();
  }
  await link.click();
}
