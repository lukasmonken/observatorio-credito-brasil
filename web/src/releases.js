import { finite, monthDate, monthNumber } from "./model.js";

// Agenda do BCB por grupo. O arquivo da agenda traz o dia, não o mês do dado:
// lag é a distância usual entre o mês da divulgação e o da referência.
const groups = [
  { key: "external", name: "Setor externo", text: "Exportações, importações e transações correntes",
    page: "external", code: 22707, lag: 1, topic: "external" },
  { key: "ibc", name: "IBC-Br", text: "Índice mensal de atividade do Banco Central", page: "activity", code: 24364, lag: 2, topic: "activity" },
  { key: "credit", name: "Crédito", text: "Saldos, concessões, juros e inadimplência", page: "credit", code: 20539, lag: 1, topic: "credit" },
  { key: "fiscal", name: "Contas públicas", text: "Dívida e resultado do setor público", page: "fiscal", code: 13762, lag: 1, topic: "fiscal" },
];

// Pesquisas do IBGE. A agenda traz o período do dado.
const surveys = {
  ipca: { name: "IPCA e INPC", text: "Inflação oficial do mês", page: "inflation", code: 433, topic: "inflation" },
  ipca15: { name: "IPCA-15", text: "Prévia da inflação do mês", page: "inflation", code: 7478, topic: "inflation" },
  unemployment: { name: "Desemprego e renda", text: "PNAD Contínua, trimestre encerrado no mês", page: "labor", code: 24369, topic: "labor" },
  states: { name: "Desemprego nos estados", text: "PNAD Contínua trimestral", page: "labor", topic: "labor", quarterly: true },
  gdp: { name: "PIB", text: "Contas nacionais trimestrais", page: "activity", code: 22099, topic: "activity", quarterly: true },
  industry: { name: "Produção industrial", text: "Pesquisa mensal da indústria", page: "activity", code: 21859, topic: "activity" },
  retail: { name: "Vendas do comércio", text: "Pesquisa mensal do comércio", page: "activity", code: 1455, topic: "activity" },
  services: { name: "Volume de serviços", text: "Pesquisa mensal de serviços", page: "activity", code: 23982, topic: "activity" },
};

// Todas as datas conhecidas a partir do dia corrente em Brasília.
// Uma divulgação já incorporada à base sai da lista, mesmo no próprio dia.
export function allReleases(data, today) {
  const calendar = data.manifest.summary?.release_calendar || {};
  const latest = code => data.rows.findLast(r => r.code === code && finite(r.original))?.date;
  const items = [];
  for (const { key, code, lag, ...group } of groups) {
    const last = latest(code);
    if (!last) continue;
    for (const date of Object.values(calendar[key] || {})) {
      const reference = monthDate(monthNumber(date) - lag);
      if (date >= today && reference > last) items.push({ ...group, date, reference, source: "Banco Central" });
    }
  }
  for (const [date, key, reference] of data.ibge_calendar?.events || []) {
    if (date < today || !surveys[key]) continue;
    const { code, ...survey } = surveys[key];
    if (!code || !(latest(code) >= reference)) items.push({ ...survey, date, reference, source: "IBGE" });
  }
  // Reuniões posteriores à última pesquisa Focus. As de data estimada ficam de fora.
  for (const [, date, , estimated] of data.focus?.rows?.at(-1)?.meetings || [])
    if (!estimated && date >= today) items.push({ date, reference: null, name: "Decisão do Copom", text: "Meta para a taxa Selic",
      page: "credit", topic: "copom", source: "Banco Central" });
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, "pt-BR"));
}

// Só a próxima data de cada divulgação.
export function nextReleases(data, today) {
  const seen = new Set();
  return allReleases(data, today).filter(({ name }) => !seen.has(name) && seen.add(name));
}

// "11/2026" ou "4º trimestre de 2026".
export const referenceText = ({ reference, quarterly }, month) => !reference ? ""
  : quarterly ? Math.ceil(Number(reference.slice(5, 7)) / 3) + "º trimestre de " + reference.slice(0, 4) : month(reference);
export const dataText = (item, month) => item.reference ? "dados " + (item.quarterly ? "do " : "de ") + referenceText(item, month) : "";
