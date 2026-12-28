import { colors, columnLabel, finite, monthNumber, monthDate, periodRows } from "./model.js";
import { shareHash } from "./share.js";

// Campos em R$ milhões, na ordem da tabela 1.1 do RTN.
const revenue = ["tax", "incentives", "pensions", "other_revenue"];
const expenses = ["benefits", "payroll", "mandatory", "programmed"];
export const accounts = Object.fromEntries(
  ["gross", ...revenue, "transfers", "net", "expense", ...expenses, "primary"]
    .map(key => [key, columnLabel(key)]),
);
const periods = { month: "No mês", year: "Acumulado no ano", rolling: "Últimos 12 meses" };
const balances = ["gross", "transfers", "net", "expense", "primary"];
const source = "Tesouro Nacional · RTN · Tabela 1.1";
const scope = "Governo Central";

// Somar antes de recortar o gráfico. Uma janela incompleta nunca vira zero.
export function treasurySeries(raw, mode) {
  if (!Object.hasOwn(periods, mode)) throw new Error("Período inválido");
  const months = new Map(raw.map(row => [monthNumber(row.date), row]));
  if (months.size !== raw.length) throw new Error("Mês duplicado na série do Tesouro");
  return raw.map(({ date }) => {
    const end = monthNumber(date);
    const size = mode === "month" ? 1 : mode === "year" ? end % 12 + 1 : 12;
    const window = Array.from({ length: size }, (_, i) => months.get(end - size + 1 + i));
    const result = { date, start: monthDate(end - size + 1) };
    for (const key of Object.keys(accounts)) {
      result[key] = window.every(r => finite(r?.[key]))
        ? window.reduce((sum, r) => sum + r[key], 0) : null;
    }
    return result;
  });
}

export function treasuryExport(rows, mode, data) {
  return rows.map(row => ({
    date: row.date, window_start: row.start, reference_basis: periods[mode],
    ...Object.fromEntries(Object.keys(accounts).map(key => [key, row[key]])),
    unit: "R$ milhões correntes", scope, sign_convention: "Resultado primário positivo indica superávit",
    source, source_url: data.source_url, file_url: data.file_url,
    source_updated_at: data.source_updated_at, collected_at: data.collected_at, sha256: data.sha256,
  }));
}

export function renderTreasury(main, data, ui) {
  const { el, state, select, periodShortcuts, note, message, number, month, link, charts, table, download, details, pageHash } = ui;
  if (!data?.rows?.length) {
    main.append(message("Série do Tesouro indisponível nesta versão. As séries do Banco Central permanecem disponíveis."));
    return;
  }
  const raw = data.rows;
  const bn = value => finite(value) ? number(value / 1000) : "—";
  const money = value => finite(value) ? "R$ " + bn(value) + " bi" : "Sem dados";
  const delta = (value, before) => finite(value) && finite(before) ? value - before : null;
  const options = rows => [...rows].reverse().map(r => [r.date, month(r.date)]);
  const periodLabel = row => row.start === row.date ? month(row.date) : month(row.start) + " a " + month(row.date);
  const controls = el("div", { class: "filters treasury-filters" },
    select("treasury-period", "Apuração", Object.entries(periods), "month"),
    select("treasurystart", "Início do histórico", options(raw), raw.at(-60)?.date || raw[0].date),
    select("treasuryend", "Fim do histórico", options(raw), raw.at(-1).date),
    periodShortcuts("treasury", raw.map(r => r.date)));
  main.append(el("h3", {}, "Governo Central · Receitas e despesas primárias"),
    note("Tesouro Nacional, Previdência Social e Banco Central. Valores correntes, sem correção pela inflação. Aqui, resultado positivo indica superávit."),
    controls);
  const mode = state["treasury-period"];
  if (state.treasurystart > state.treasuryend) {
    main.append(message("O início do histórico deve ser anterior ou igual ao fim.", "alert"));
    return;
  }
  const series = treasurySeries(raw, mode);
  const rows = periodRows(series, state.treasurystart, state.treasuryend);
  if (!rows.length) {
    main.append(message("Selecione um período com valores do Tesouro."));
    return;
  }
  controls.append(select("treasury-reference", "Referência do resumo", options(rows), rows.at(-1).date));
  const ref = rows.find(row => row.date === state["treasury-reference"]);
  const previous = series.find(row => monthNumber(row.date) === monthNumber(ref.date) - 12);
  const all = pageHash("fiscal", { treasurystart: raw[0].date, treasuryend: raw.at(-1).date });
  const full = rows.length === raw.length;
  main.append(el("div", { class: "summary-range" },
    el("span", {}, `Resumo de ${periodLabel(ref)} · R$ bilhões`),
    full ? null : el("a", { href: all }, "Ver histórico desde " + month(raw[0].date))));

  const cards = el("div", { class: "kpis summary-cards treasury-cards" });
  for (const key of ["net", "expense", "primary"]) {
    const value = ref[key];
    const diff = delta(value, previous?.[key]);
    const sign = key !== "primary" || !finite(value) ? "" :
      value > 0 ? "Superávit" : value < 0 ? "Déficit" : "Equilíbrio";
    cards.append(el("article", { class: "kpi" },
      el("h4", { class: "label" }, accounts[key], sign && " · " + sign),
      el("div", { class: "value" }, money(value)),
      el("small", {}, diff == null ? "Sem comparação anual" :
        `${diff > 0 ? "+" : ""}${bn(diff)} bi ante ${periodLabel(previous)}`)));
  }
  main.append(cards);
  if (!finite(ref.primary)) main.append(message("Janela incompleta para a referência escolhida. Nenhuma soma parcial foi usada."));
  if (mode !== "month") main.append(note(mode === "year"
    ? "Cada ponto soma de janeiro ao mês indicado, inclusive quando o gráfico começa depois de janeiro."
    : "Cada ponto soma 12 meses completos até a referência. Janelas consecutivas compartilham 11 meses."));

  const plotBox = el("section", { class: "chart-wrap treasury-chart" });
  const choices = [["comparison", "Receita líquida e despesa total"], ...Object.entries(accounts)];
  plotBox.append(select("treasury-chart", "Indicadores do gráfico", choices, "comparison"));
  const selected = state["treasury-chart"];
  const keys = selected === "comparison" ? ["net", "expense"] : [selected];
  plotBox.append(el("div", { class: "actions" }, keys.map(key =>
    el("a", { href: shareHash("comparison", { "comparison-view": "money", "money-code": key }) },
      accounts[key] + " · Comparar valores mensais pelo IPCA"))));
  const title = choices.find(([key]) => key === selected)[1];
  const label = `${title} · ${periods[mode]}`;
  const plot = el("div", { class: "chart", role: "group", "aria-label": label }, "Carregando gráfico…");
  const period = month(rows[0].date) + "–" + month(rows.at(-1).date);
  const traces = keys.map((key, i) => ({
    name: accounts[key], unit: "R$ bilhões", metric: key, color: colors[i],
    rows: rows.map(row => ({ date: row.date, reference_period: periodLabel(row), [key]: finite(row[key]) ? row[key] / 1000 : null })),
  }));
  plotBox.append(note(`${periods[mode]} · R$ bilhões correntes · ${period}`),
    details("Ver histórico em tabela", table(rows,
      [["date", "Referência", month], ...keys.map(k => [k, accounts[k] + " (R$ bi)", bn])])), plot,
    note(`${source} · ${scope} · ${period}`));
  main.append(plotBox);
  charts().then(c => c.drawLines(plot, traces, ["R$ bilhões"], {
    title: label, source: `${source} · ${scope}`, period, asOf: data.collected_at.slice(0, 10),
  })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("Não foi possível carregar o gráfico. Consulte o histórico em tabela.", "error"));
  });

  const breakdown = Object.keys(accounts).map(key => ({
    account: accounts[key], current: ref[key], previous: previous?.[key] ?? null,
    difference: delta(ref[key], previous?.[key]), key,
  }));
  const columns = [
    ["account", "Rubrica"], ["current", periodLabel(ref), bn],
    ["previous", previous ? periodLabel(previous) : "Ano anterior", bn],
    ["difference", "Diferença (R$ bi)", bn],
  ];
  main.append(el("h3", {}, "Da arrecadação ao resultado primário"),
    note("A receita total menos as transferências resulta na receita líquida. Descontando a despesa total, chega-se ao resultado primário. Valores em R$ bilhões correntes."),
    table(balances.map(key => breakdown.find(row => row.key === key)), columns));
  for (const [heading, keys] of [
    ["Composição da receita total", revenue],
    ["Composição da despesa total", expenses],
  ]) main.append(details(heading + " · R$ bilhões", table(breakdown.filter(r => keys.includes(r.key)), columns)));
  main.append(
    el("div", { class: "actions" }, el("a", { class: "text-link", href: shareHash("fiscal", { "fiscal-view": "contas" }) }, "Abrir cada conta em detalhe")),
    download("Baixar receitas e despesas · CSV", treasuryExport(rows, mode, data), `governo-central-${mode}.csv`),
    note("O CSV contém as 13 rubricas no intervalo selecionado, em R$ milhões correntes, com a fonte e as datas de cada janela."),
    details("Fonte e metodologia · Tesouro Nacional",
      note("A tabela 1.1 do Resultado do Tesouro Nacional (RTN) registra os fluxos primários do Governo Central pelo critério acima da linha. O saldo exclui juros. A apuração do BCB para o setor público consolidado tem outra abrangência e convenção de sinal."),
      note("Os componentes mantêm os sinais da fonte. A programação financeira do Executivo inclui despesas obrigatórias com controle de fluxo e despesas discricionárias. Totais podem divergir na tela por arredondamento."),
      note(`Publicação da fonte em ${data.source_updated_at.slice(0, 10).split("-").reverse().join("/")}. Histórico de ${month(raw[0].date)} a ${month(raw.at(-1).date)}.`),
      el("div", { class: "actions" }, link("Consultar Tesouro Transparente", data.source_url),
        link("Planilha oficial do RTN · XLSX", data.file_url))));
}
