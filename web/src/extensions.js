import { tools } from "./calculators.js";
import { resilient } from "./version.js";

// Os dados e gráficos das abas adicionais só são baixados após uma escolha.
// `embed` libera o botão Incorporar. `ignore` lista filtros que não mudam o gráfico, e `keep`, escolhas feitas por link, sem campo na tela. Simulações ficam de fora.
const topics = {
  composition: [{ id: "credit_detail", key: "detail", label: "Juros e prazos por modalidade",
    base: "Saldos por segmento", source: "BCB · Crédito com recursos livres",
    embed: {}, load: () => import("./credit_detail.js").then(m => m.renderCreditDetail) },
  { id: "credit_states", key: "states", label: "Crédito por estado",
    source: "Banco Central · Crédito e inadimplência por estado",
    embed: {}, load: () => import("./credit-states.js").then(m => m.renderCreditStates) },
  { id: "sector_credit", key: "sectors", label: "Crédito por atividade",
    source: "Banco Central · Crédito por atividade econômica",
    embed: {}, load: () => import("./sector-credit.js").then(m => m.renderSectorCredit) }],
  ifdata: [{ id: "bank_rates", also: ["bank_rates_history"], key: "rates", label: "Juros por banco",
    base: "Capital e balanço", source: "Banco Central · Taxas de juros por instituição financeira",
    load: () => import("./bank-rates.js").then(m => m.renderBankRates) },
  { id: "bank_fees", key: "fees", label: "Tarifas", source: "Banco Central · Tarifas declaradas pelas instituições",
    load: () => import("./bank-fees.js").then(m => m.renderBankFees) },
  { id: "bank_rates", dataset: "loan_rates", key: "loan", label: "Simulador de empréstimo",
    source: "Simulação com as taxas de juros por instituição do Banco Central",
    load: () => import("./loan.js").then(m => m.renderLoan) },
  // Só depende do que a pessoa digita. Fica junto do simulador e segue a mesma base.
  { id: "bank_rates", dataset: "prepay_rates", key: "prepay", label: "Antecipar parcelas",
    source: "Simulação com os juros informados do contrato",
    load: () => import("./prepay.js").then(m => m.renderPrepay) },
  { id: "bank_rates", dataset: "loan_rates", key: "debt", label: "Dívida no cartão ou cheque",
    source: "Simulação com as taxas de juros por instituição do Banco Central",
    load: () => import("./debt.js").then(m => m.renderDebt) },
  { id: "bank_rates", dataset: "loan_rates", key: "switch", label: "Trocar a dívida de banco",
    source: "Simulação com as taxas de juros por instituição do Banco Central",
    load: () => import("./switch-debt.js").then(m => m.renderSwitch) }],
  activity: [{ id: "housing", key: "housing", label: "Imóveis e construção",
    base: "Indicadores de atividade", source: "Mercado imobiliário e custos da construção",
    embed: {}, load: () => import("./housing.js").then(m => m.renderHousing) },
  { id: "pix", key: "pix", label: "Pix", source: "Banco Central · Pix e meios de pagamento",
    embed: { ignore: ["pix-date"] }, load: () => import("./pix.js").then(m => m.renderPix) },
  // Junta três bases já publicadas: preços de imóveis, juros por banco e CDI com TR.
  { id: "housing", also: ["bank_rates", "savings"], dataset: "home_base", key: "home", label: "Financiar ou alugar",
    source: "Simulação com dados do Banco Central, IBGE e FipeZAP",
    load: () => import("./home.js").then(m => m.renderHome) },
  // Sem `id`: usa só as séries de inflação que já vêm com o site.
  { key: "rent", label: "Reajuste de aluguel", source: "IPCA e INPC do IBGE, IGP-M da FGV · Distribuição pelo Banco Central",
    load: () => import("./rent.js").then(m => m.renderRent) }],
  labor: [{ id: "jobs", key: "jobs", label: "Emprego com carteira",
    base: "Desocupação e renda", source: "Ministério do Trabalho e Emprego · Novo Caged · Distribuição pelo Banco Central",
    embed: {}, load: () => import("./jobs.js").then(m => m.renderJobs) },
  { id: "informality", key: "informality", label: "Informalidade e subutilização",
    source: "IBGE · PNAD Contínua",
    embed: {}, load: () => import("./informality.js").then(m => m.renderInformality) },
  { id: "minimum_wage", key: "wage", label: "Salário mínimo", source: "Banco Central · Salário mínimo, e IBGE · INPC e IPCA",
    embed: {}, load: () => import("./minimum-wage.js").then(m => m.renderMinimumWage) },
  // Usa também o INPC, que já vem com a página de inflação.
  { id: "minimum_wage", key: "work", label: "CLT ou PJ",
    source: "Simulação com as regras do INSS, da Receita Federal e da CLT",
    load: () => import("./work.js").then(m => m.renderWork) },
  { id: "minimum_wage", key: "salary", label: "Salário e inflação",
    source: "IPCA e INPC do IBGE, e salário mínimo · Distribuição pelo Banco Central",
    load: () => import("./salary.js").then(m => m.renderSalary) }],
  // A página Comparações já tem abas próprias. Esta entra ao lado delas e reaproveita a base de crédito.
  comparison: [{ id: "credit_states", dataset: "compare_states", key: "states", label: "Estados", inline: true,
    source: "Banco Central · Crédito por estado, e IBGE · PNAD Contínua trimestral",
    embed: {}, load: () => import("./compare-states.js").then(m => m.renderCompareStates) },
  { id: "credit_states", also: ["informality", "housing", "state_income"], dataset: "portrait_credit", key: "portrait",
    label: "Retrato do estado", inline: true, source: "IBGE, Banco Central e FipeZAP",
    embed: {}, load: () => import("./state-portrait.js").then(m => m.renderStatePortrait) },
  { id: "state_gdp", key: "gdp", label: "PIB dos estados", inline: true, source: "IBGE · Contas Regionais do Brasil",
    embed: { ignore: ["gdp-year"] }, load: () => import("./state-gdp.js").then(m => m.renderStateGdp) },
  { id: "state_retail", key: "retail", label: "Vendas do comércio", inline: true, source: "IBGE · Pesquisa Mensal de Comércio",
    embed: { ignore: ["retail-date"] }, load: () => import("./state-retail.js").then(m => m.renderStateRetail) },
  { id: "world", key: "world", label: "Países", inline: true, source: "Banco Mundial · Indicadores anuais",
    embed: { ignore: ["world-date", "world-group"] }, load: () => import("./world.js").then(m => m.renderWorld) }],
  // Usa também o IPCA, que já vem com a página de inflação.
  inflation: [{ key: "movers", label: "O que mais subiu", inline: true, source: "IBGE · SIDRA · Preços por produto",
    load: () => import("./price-movers.js").then(m => m.renderMovers) },
  { id: "savings", key: "savings", label: "CDI e poupança", inline: true,
    source: "Banco Central · CDI e poupança, e IBGE · IPCA",
    load: () => import("./savings.js").then(m => m.renderSavings) },
  { id: "treasury_direct", key: "direct", label: "Tesouro Direto", inline: true, source: "Tesouro Nacional · Taxas e preços do Tesouro Direto",
    embed: {}, load: () => import("./treasury-direct.js").then(m => m.renderTreasuryDirect) },
  { id: "treasury_direct", also: ["minimum_wage"], key: "income", label: "Renda mensal", inline: true,
    source: "Simulação com as taxas do Tesouro Nacional e o IPCA do IBGE",
    load: () => import("./income.js").then(m => m.renderIncome) },
  { id: "savings", dataset: "goal_rates", key: "goal", label: "Quanto guardar por mês", inline: true,
    source: "Simulação com as taxas do Banco Central",
    load: () => import("./goal.js").then(m => m.renderGoal) },
  { key: "basket", label: "Minha inflação", inline: true, source: "IBGE · IPCA por grupo · Distribuição pelo Banco Central",
    load: () => import("./my-inflation.js").then(m => m.renderMyInflation) }],
  // Só na página Calculadoras.
  calculators: [{ id: "treasury_direct", key: "bonds", label: "Tesouro Direto até o vencimento",
    source: "Simulação com as taxas do Tesouro Nacional e do Banco Central",
    load: () => import("./bonds.js").then(m => m.renderBonds) },
  { id: "savings", dataset: "goal_rates", key: "cash", label: "À vista ou parcelado",
    source: "Simulação com as taxas do Banco Central",
    load: () => import("./cash.js").then(m => m.renderCash) },
  { id: "savings", dataset: "goal_rates", key: "reserve", label: "Reserva de emergência",
    source: "Simulação com as taxas do Banco Central",
    load: () => import("./reserve.js").then(m => m.renderReserve) }],
  fiscal: [{ id: "public_accounts", key: "contas", label: "Contas em detalhe", inline: true,
    source: "Tesouro Nacional · Resultado do Tesouro Nacional",
    embed: { ignore: ["accounts-date"], keep: ["accounts-open"] }, load: () => import("./public-accounts.js").then(m => m.renderPublicAccounts) }],
  bulletin: [{ key: "inflacao", label: "Inflação", base: "Resumo da economia", source: "Dados do IBGE, da FGV e do Banco Central",
    load: () => import("./inflation-bulletin.js").then(m => m.renderInflationBulletin) },
  { id: "state_retail", also: ["state_gdp"], key: "atividade", label: "PIB e atividade", source: "Dados do IBGE e do Banco Central",
    load: () => import("./activity-bulletin.js").then(m => m.renderActivityBulletin) },
  { id: "credit_detail", also: ["credit_states", "sector_credit"], key: "credito", label: "Juros e crédito", source: "Dados do Banco Central",
    load: () => import("./credit-bulletin.js").then(m => m.renderCreditBulletin) },
  { id: "jobs", also: ["informality", "state_income", "minimum_wage"], key: "trabalho", label: "Trabalho e renda", source: "Dados do IBGE, do Ministério do Trabalho e do Banco Central",
    load: () => import("./labor-bulletin.js").then(m => m.renderLaborBulletin) },
  { id: "comex", also: ["exchange_rates"], key: "externo", label: "Setor externo", source: "Dados do Banco Central e do MDIC",
    load: () => import("./external-bulletin.js").then(m => m.renderExternalBulletin) },
  { id: "public_accounts", key: "contas", label: "Contas públicas",
    source: "Dados do Tesouro Nacional e do Banco Central", load: () => import("./fiscal-bulletin.js").then(m => m.renderFiscalBulletin) }],
  external: [{ id: "comex", key: "comex", label: "Comércio por parceiro e produto",
    base: "Câmbio e balanço de pagamentos", source: "MDIC · Comex Stat · Comércio aduaneiro",
    embed: {}, load: () => import("./comex.js").then(m => m.renderComex) },
  { id: "exchange_rates", key: "exchange", label: "Conversor de moedas", source: "Banco Central · Cotações de fechamento (PTAX)",
    load: () => import("./exchange.js").then(m => m.renderExchange) }],
};

export const pageTopics = page => [].concat(topics[page] ?? []);
export function activeTopic(page, state) {
  const view = state[page + "-view"];
  // Na página Calculadoras, a ferramenta abre ali mesmo, com a tela do assunto dela.
  const home = page === "calculators" ? tools.find(tool => tool.view === view)?.page : page;
  return pageTopics(home).find(topic => topic.key === view);
}

async function fetchDataset({ file, sha256 }) {
  if (!/^[a-f0-9]{64}$/.test(sha256) || file !== "extension-" + sha256.slice(0, 16) + ".json")
    throw new Error("Base sem identificação");
  const response = await fetch(file);
  if (!response.ok) throw new Error("Base indisponível");
  const bytes = await response.arrayBuffer();
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map(x => x.toString(16).padStart(2, "0")).join("");
  if (hash !== sha256) throw new Error("Base divergente");
  return JSON.parse(new TextDecoder().decode(bytes));
}

// Um cache por aba: duas páginas podem usar a mesma chave e a mesma base com telas diferentes.
const caches = new Map();
export function renderTopic(topic, ui) {
  const { data, main, message, render, el } = ui;
  const ids = [topic.id, ...(topic.also || [])].filter(Boolean), names = [topic.dataset || topic.id, ...(topic.also || [])].filter(Boolean);
  const descriptors = ids.map(id => data.extensions?.[id]);
  if (descriptors.includes(undefined)) {
    main.append(message("Esta edição ainda não inclui o detalhamento selecionado."));
    return;
  }
  if (!caches.has(topic)) caches.set(topic, new Map());
  const cache = caches.get(topic);
  const entry = descriptors.map(d => d.sha256).join("");
  const hit = cache.get(entry);
  if (hit?.show) {
    const collectionDate = stamp => new Date(stamp).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    hit.show({ ...ui, collectionDate, data: { ...data, ...hit.datasets } });
    return;
  }
  // Siglas, como PIB, ficam em maiúsculas.
  const label = /^\p{Lu}\p{Ll}/u.test(topic.label) ? topic.label[0].toLowerCase() + topic.label.slice(1) : topic.label;
  const loading = message("Carregando " + label + "…");
  main.append(loading);
  const pending = hit || Promise.all([topic.load, ...descriptors.map(d => () => fetchDataset(d))].map(action => resilient(action)));
  cache.set(entry, pending);
  pending.then(([show, ...loaded]) => {
    cache.set(entry, { show, datasets: Object.fromEntries(names.map((name, i) => [name, loaded[i]])) });
    if (loading.isConnected) render();
  }).catch(() => {
    cache.delete(entry);
    if (loading.isConnected) loading.replaceWith(
      message("Não foi possível carregar estes dados. Confira a conexão.", "error"),
      el("button", { type: "button", onclick: () => location.reload() }, "Tentar novamente"));
  });
}
