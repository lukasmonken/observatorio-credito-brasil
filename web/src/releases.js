import { finite, monthDate, monthNumber } from "./model.js";

// Agenda do BCB por grupo. O arquivo da agenda traz o dia, não o mês do dado:
// lag é a distância usual entre o mês da divulgação e o da referência.
const groups = [
  { key: "external", name: "Setor externo", text: "Exportações, importações e transações correntes",
    page: "external", code: 22707, lag: 1 },
  { key: "ibc", name: "IBC-Br", text: "Índice mensal de atividade do Banco Central", page: "activity", code: 24364, lag: 2 },
  { key: "credit", name: "Crédito", text: "Saldos, concessões, juros e inadimplência", page: "credit", code: 20539, lag: 1 },
  { key: "fiscal", name: "Contas públicas", text: "Dívida e resultado do setor público", page: "fiscal", code: 13762, lag: 1 },
];

// Só a próxima data de cada grupo, a partir do dia corrente em Brasília.
// Uma divulgação já incorporada à base sai da lista, mesmo no próprio dia.
export function nextReleases(data, today) {
  const calendar = data.manifest.summary?.release_calendar || {};
  const items = [];
  for (const group of groups) {
    const last = data.rows.findLast(r => r.code === group.code && finite(r.original))?.date;
    if (!last) continue;
    const next = Object.values(calendar[group.key] || {}).sort()
      .map(date => ({ date, reference: monthDate(monthNumber(date) - group.lag) }))
      .find(({ date, reference }) => date >= today && reference > last);
    if (next) items.push({ ...next, name: group.name, text: group.text, page: group.page });
  }
  // Reuniões posteriores à última pesquisa Focus. As de data estimada ficam de fora.
  const meeting = (data.focus?.rows?.at(-1)?.meetings || [])
    .filter(([, , , estimated]) => !estimated).map(([, date]) => date).sort().find(date => date >= today);
  if (meeting) items.push({ date: meeting, reference: null, name: "Decisão do Copom", text: "Meta para a taxa Selic", page: "credit" });
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, "pt-BR"));
}
