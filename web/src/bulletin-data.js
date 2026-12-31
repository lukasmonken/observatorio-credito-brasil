// Conteúdo do boletim mensal. A página e o PDF usam os mesmos valores.
import { accountingChange, inflationTarget } from "./credit-context.js";
import { finite, monthDate, monthNumber, number, readable } from "./model.js";
import { laborPeriod } from "./labor.js";

export const editionCount = 12;
const names = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const monthName = date => names[Number(date.slice(5, 7)) - 1] + " de " + date.slice(0, 4);
export const bulletinFile = date => "boletim/boletim-" + date.slice(0, 7) + ".pdf";
export const completeFile = date => "boletim/completo-" + date.slice(0, 7) + ".pdf";

// `step` é a distância até o dado anterior comparável. O PIB é trimestral. Na PNAD, trimestres vizinhos se sobrepõem.
const groups = [
  ["Inflação", [
    [433, "original", "IPCA no mês", "%"], [433, "inflation12", "IPCA em 12 meses", "%"],
    [188, "inflation12", "INPC em 12 meses", "%"], [189, "inflation12", "IGP-M em 12 meses", "%"]]],
  ["Atividade", [
    [22109, "qoq_pct", "PIB, frente ao trimestre anterior", "%", 3], [24364, "mom_pct", "IBC-Br, frente ao mês anterior", "%"],
    [21859, "yoy_pct", "Produção industrial, em um ano", "%"], [1455, "yoy_pct", "Vendas do comércio, em um ano", "%"],
    [23982, "yoy_pct", "Volume de serviços, em um ano", "%"]]],
  ["Trabalho", [
    [24369, "original", "Desocupação", "%", 3], [24382, "original", "Rendimento médio real", "R$", 3]]],
  ["Juros e crédito", [
    [432, "original", "Meta Selic, no fim do mês", "% a.a."], [20714, "original", "Juros médios dos novos empréstimos", "% a.a."],
    [20539, "yoy_pct", "Saldo de crédito, em um ano", "%"], [21084, "original", "Inadimplência das famílias", "%"],
    [21083, "original", "Inadimplência das empresas", "%"]]],
  ["Famílias", [
    [29037, "original", "Endividamento, em relação à renda do ano", "%"], [29034, "original", "Renda mensal comprometida com dívidas", "%"]]],
  ["Setor externo", [
    [3698, "original", "Dólar médio no mês", "R$"], [22707, "original", "Saldo comercial de bens", "US$ milhões"]]],
  ["Contas públicas", [
    [13762, "original", "Dívida bruta", "% do PIB"], [5793, "original", "Déficit primário em 12 meses", "% do PIB"]]],
];
const inflationGroups = [1635, 1636, 1637, 1638, 1639, 1640, 1641, 1642, 1643];
const charts = [
  [433, "inflation12", "IPCA em 12 meses (%)", { target: inflationTarget }], [432, "original", "Meta Selic (% a.a.)"],
  [24369, "original", "Desocupação (%)", { digits: 1 }], [21084, "original", "Inadimplência das famílias (%)", { marker: accountingChange }],
  [3698, "original", "Dólar médio no mês (R$)"], [20714, "original", "Juros médios dos novos empréstimos (% a.a.)"],
];

// Séries do IBGE e o IBC-Br saem com uma casa decimal.
const oneDigit = new Set([22109, 24364, 21859, 1455, 23982, 24369]);
export function show(value, unit, code) {
  if (!finite(value)) return "—";
  if (unit === "US$ milhões") return readable(value, unit);
  if (unit === "R$") return "R$ " + number(value, code === 3698 ? 2 : 0);
  return number(value, oneDigit.has(code) ? 1 : 2) + (unit.startsWith("%") ? "%" : "");
}

// O BCB data o PIB no início do trimestre. A PNAD já usa o mês final.
const endOf = (code, date) => code === 22109 ? monthDate(monthNumber(date) + 2) : date;
const reference = (code, date) => code === 22109 ? `${Math.ceil(Number(date.slice(5, 7)) / 3)}º tri/${date.slice(0, 4)}`
  : [24369, 24382].includes(code) ? laborPeriod(date) : date.slice(5, 7) + "/" + date.slice(0, 4);

export function indexRows(rows) {
  const index = new Map();
  for (const row of rows) {
    if (!index.has(row.code)) index.set(row.code, new Map());
    index.get(row.code).set(row.date, row);
  }
  return index;
}

// O IPCA define a edição mais recente, porque resume o mês e sai no início do seguinte.
export function editions(rows) {
  const last = rows.filter(r => r.code === 433 && finite(r.original)).map(r => r.date).sort().at(-1);
  return last ? Array.from({ length: editionCount }, (_, i) => monthDate(monthNumber(last) - i)) : [];
}

export function buildBulletin(index, edition) {
  const valueAt = (code, metric, date) => index.get(code)?.get(date)?.[metric] ?? null;
  const back = (date, months) => monthDate(monthNumber(date) - months);
  const latest = (code, metric) => [...(index.get(code)?.values() || [])]
    .filter(r => finite(r[metric]) && endOf(code, r.date) <= edition).map(r => r.date).sort().at(-1);
  return {
    edition, title: monthName(edition),
    groups: groups.map(([name, items]) => ({ name, rows: items.map(([code, metric, label, unit, step = 1]) => {
      const date = latest(code, metric), read = d => date ? valueAt(code, metric, d) : null;
      const values = date ? [read(date), read(back(date, step)), read(back(date, 12))] : [null, null, null];
      return { code, metric, label: unit === "% do PIB" ? label + " (% do PIB)" : label, date, values,
        reference: date ? reference(code, date) : "—", late: !!date && endOf(code, date) < edition,
        value: show(values[0], unit, code), previous: show(values[1], unit, code), year: show(values[2], unit, code) };
    }) })),
    inflation: inflationGroups.map(code => ({ code, date: edition, values: [valueAt(code, "original", edition), valueAt(code, "inflation12", edition)] }))
      .filter(r => finite(r.values[0])).sort((a, b) => b.values[0] - a.values[0])
      .map(r => ({ ...r, month: show(r.values[0], "%"), annual: show(r.values[1], "%") })),
    charts: charts.map(([code, metric, title, extra = {}]) => ({ code, title, ...extra,
      points: Array.from({ length: 61 }, (_, i) => back(edition, 60 - i)).map(date => ({ date, value: valueAt(code, metric, date) })) })),
  };
}

export const bulletinNotes = [
  "Cada linha traz o último dado do período da edição. A coluna Anterior mostra o mês anterior. No PIB e na PNAD, mostra o trimestre anterior sem sobreposição.",
  "Valores da base publicada na data da coleta. As fontes revisam os dados, e as edições são refeitas a cada atualização.",
  "A regra contábil dos atrasos mudou em janeiro de 2025. Comparar a inadimplência antes e depois exige cautela.",
  "Déficit primário é quanto a despesa do setor público passa da receita, sem contar os juros. Valor negativo é superávit.",
];
