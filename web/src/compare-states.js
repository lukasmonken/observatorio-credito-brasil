import { accountingChange } from "./credit-context.js";
import { placeHistory } from "./credit-states.js";
import { finite } from "./model.js";

const people = "https://sidra.ibge.gov.br/tabela/4099";
const lastMonth = quarter => quarter.slice(0, 4) + "-" + String(3 * Number(quarter.slice(-1))).padStart(2, "0") + "-01";
const yearBefore = quarter => String(Number(quarter.slice(0, 4)) - 1) + quarter.slice(4);

// Crédito no último mês do trimestre e desocupação no mesmo trimestre, para os 27 estados e o Brasil.
export function stateRows(credit, labor, quarter) {
  const i = credit.dates.indexOf(lastMonth(quarter));
  const rates = new Map(labor.filter(r => r.level !== "N2").map(r => [r.name, r.rates]));
  const read = (id, name) => {
    const [all, families, firms] = ["Total", "PF", "PJ"].map(s => placeHistory(credit, id, s)[i]);
    const now = rates.get(name)?.[quarter] ?? null, before = rates.get(name)?.[yearBefore(quarter)] ?? null;
    return { id, name, balance: all.balance, share: all.share, growth: all.growth,
      families: 100 * families.balance / all.balance, default_pf: families.default, default_pf_change: families.change,
      default_pj: firms.default, unemployment: now,
      unemployment_change: finite(now) && finite(before) ? Number((now - before).toFixed(1)) : null };
  };
  const states = credit.places.filter(p => p.region).map(p => read(p.id, p.name));
  return { brazil: read("BR", "Brasil"), states };
}

// Posição do maior para o menor valor. Estados empatados dividem a mesma posição.
export const position = (states, key, value) => finite(value) ? 1 + states.filter(s => s[key] > value).length : null;

export function renderCompareStates({ main, data, el, note, select, state, table, details,
  number, month, download, message, charts, colors, collectionDate }) {
  const credit = data.compare_states, labor = data.regional_labor || [];
  const national = labor.find(r => r.level === "N1");
  const quarters = Object.keys(national?.rates || {}).filter(q => credit.dates.includes(lastMonth(q))).sort().reverse();
  if (!quarters.length) {
    main.append(message("Não há trimestre com dados de crédito e de desocupação nesta publicação."));
    return;
  }
  const quarterName = q => q.slice(-1) + "º trimestre de " + q.slice(0, 4);
  const names = credit.places.filter(p => p.region).map(p => [p.id, p.name]);
  main.append(el("div", { class: "filters" },
    select("compare-a", "Primeiro estado", names, "SP"), select("compare-b", "Segundo estado", names, "RJ"),
    select("compare-quarter", "Trimestre", quarters.map(q => [q, quarterName(q)]))));
  const quarter = state["compare-quarter"], reference = lastMonth(quarter);
  const { brazil, states } = stateRows(credit, labor, quarter);
  const [a, b] = ["compare-a", "compare-b"].map(key => states.find(s => s.id === state[key]));
  if (a === b) {
    main.append(message("Escolha dois estados diferentes.", "alert"));
    return;
  }

  const one = value => number(value, 1);
  const signed = digits => value => (value > 0 ? "+" : "") + number(value, digits);
  const measures = [
    ["unemployment", "Desocupação (%)", one], ["unemployment_change", "Desocupação em 12 meses (p.p.)", signed(1)],
    ["default_pf", "Inadimplência das famílias (%)", number], ["default_pf_change", "Inadimplência das famílias em 12 meses (p.p.)", signed(2)],
    ["default_pj", "Inadimplência das empresas (%)", number], ["balance", "Saldo de crédito (R$ bi)", one],
    ["share", "Parte do crédito do Brasil (%)", one], ["growth", "Saldo de crédito em 12 meses (%)", signed(1)],
    ["families", "Parte das famílias no saldo (%)", one],
  ];
  const cell = (row, key, format) => finite(row[key]) ? format(row[key]) : "—";
  const ranked = (row, key, format) => finite(row[key]) ? format(row[key]) + " · " + position(states, key, row[key]) + "º" : "—";
  main.append(el("h3", {}, a.name + " e " + b.name + " · " + quarterName(quarter)),
    el("div", { class: "compare-table" }, table(measures.map(([key, label, format]) => ({ label,
      a: ranked(a, key, format), b: ranked(b, key, format), brazil: cell(brazil, key, format) })),
    [["label", "Medida"], ["a", a.name], ["b", b.name], ["brazil", "Brasil"]])),
    note("Ao lado de cada valor está a posição entre os 27 estados, do maior para o menor. O 1º lugar não significa melhor nem pior. A desocupação é a média do trimestre. O crédito é o do fim do trimestre, em " + month(reference) + "."));

  const end = credit.dates.indexOf(reference), title = "Inadimplência das famílias · " + a.name + " e " + b.name;
  const lines = [[a.id, a.name], [b.id, b.name], ["BR", "Brasil"]]
    .map(([id, name]) => [name, placeHistory(credit, id, "PF").slice(0, end + 1)]);
  const period = month(credit.dates[0]) + " a " + month(reference);
  const marker = reference >= accountingChange.date ? accountingChange : undefined;
  const source = "BCB/SGS " + [a, b].map(s => credit.places.find(p => p.id === s.id).default.PF).join(" e ");
  const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
  const section = el("section", { class: "chart-wrap" }, el("h3", {}, title), plot, note(source + " · " + period + " · %"));
  if (marker) section.append(el("a", { class: "methodology-break", href: marker.source, target: "_blank", rel: "noopener" },
    marker.label + " · A comparação da inadimplência entre períodos requer cautela."));
  section.append(details("Ver histórico em tabela", table(lines[0][1].map((row, j) => ({ date: row.date,
    a: row.default, b: lines[1][1][j].default, brazil: lines[2][1][j].default })).reverse(),
  [["date", "Referência", month], ["a", a.name + " (%)", number], ["b", b.name + " (%)", number], ["brazil", "Brasil (%)", number]])));
  main.append(section);
  charts().then(c => c.drawLines(plot, lines.map(([name, rows], j) => ({
    name, color: colors[j], unit: "%", metric: "default", rows, methodologyBreak: !!marker })), ["%"], {
    title, source, period, asOf: collectionDate(credit.collected_at), methodologyBreak: marker,
  })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico em tabela.", "error"));
  });

  const ordered = [...states].sort((x, y) => (y.unemployment ?? -1) - (x.unemployment ?? -1) || x.name.localeCompare(y.name, "pt-BR"));
  const headers = { quarter: "Trimestre", credit_month: "Mês do crédito", id: "Sigla", place: "Localidade",
    ...Object.fromEntries(measures.map(([key, label]) => [key, label])), source: "Fonte" };
  const exported = [brazil, ...ordered].map(({ name, ...row }) => ({ quarter: quarterName(quarter), credit_month: reference,
    id: row.id, place: name, ...Object.fromEntries(measures.map(([key]) => [key, row[key]])),
    source: "IBGE, PNAD Contínua, tabela 4099; BCB/SGS, crédito por estado" }));
  main.append(details("Ver os 27 estados", el("div", { class: "states-table" }, table(ordered, [["name", "Estado"],
    ["unemployment", "Desocupação (%)", one], ["default_pf", "Inadimplência das famílias (%)", number],
    ["default_pj", "Inadimplência das empresas (%)", number], ["balance", "Saldo (R$ bi)", one],
    ["growth", "Saldo em 12 meses (%)", one]]))));
  const panel = details("Detalhes técnicos",
    note("Desocupação: parte da força de trabalho de 14 anos ou mais que procura trabalho e não tem, sem ajuste sazonal. É uma estimativa por amostra. Diferenças pequenas entre estados podem não ser reais."),
    note("Inadimplência: parte da dívida com atraso acima de 90 dias. O saldo é o valor que falta pagar, em reais da época. Estados mais populosos tendem a ter saldo maior. O Brasil soma os 27 estados no crédito e usa a taxa nacional do IBGE na desocupação."),
    note("A posição considera o valor sem arredondar no crédito e com uma casa decimal na desocupação, como o IBGE divulga. Estados empatados têm a mesma posição."),
    note("Medidas altas ou baixas ao mesmo tempo não mostram que uma causa a outra."),
    el("div", { class: "actions" },
      el("a", { href: people, target: "_blank", rel: "noopener" }, "IBGE · Tabela 4099"),
      ...[a, b].map(s => { const code = credit.places.find(p => p.id === s.id).default.PF;
        return el("a", { href: "https://api.bcb.gov.br/dados/serie/bcdata.sgs." + code + "/dados?formato=json", target: "_blank", rel: "noopener" },
          "Inadimplência das famílias, " + s.name + " · SGS " + code); })));
  panel.className = "technical-details";
  main.append(download("Baixar comparação dos estados · CSV", exported,
    "comparacao-estados-" + quarter.slice(0, 4) + "-T" + quarter.slice(-1) + ".csv", undefined, key => headers[key]), panel);
}
