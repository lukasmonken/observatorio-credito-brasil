import "./ifdata.css";
import { colors, finite, monthDate, monthNumber } from "./model.js";

const kinds = { group: "Conglomerados prudenciais", independent: "Instituições independentes" };
// O filtro usa o nome curto para caber no celular. As notas do gráfico trazem o nome completo.
const kindOptions = { group: "Conglomerados", independent: "Independentes" };
const rates = {
  basel: "Índice de Basileia",
  cet1: "Índice de Capital Principal",
  tier1: "Índice de Capital Nível I",
};
const capital = {
  pr: "Patrimônio de Referência (PR)",
  rwa: "Ativos ponderados pelo risco (RWA)",
};
const balances = { assets: "Ativo total", equity: "Patrimônio líquido", loans: "Carteira de crédito" };
const metrics = { ...rates, ...capital, ...balances };
const profitPeriod = date => {
  const end = Number(date.slice(5, 7));
  const start = end <= 6 ? "jan" : "jul";
  return start + "–" + ["mar", "jun", "set", "dez"][end / 3 - 1] + "/" + date.slice(0, 4);
};
const source = "Banco Central · IFData";
const methodology = "https://www.bcb.gov.br/conteudo/dadosabertos/BCBDesig/IFData%20-%20Esclarecimentos%20e%20Metodologia.pdf";
const quarter = date => Number(date.slice(5, 7)) / 3 + "º tri/" + date.slice(0, 4);
const unit = key => Object.hasOwn(rates, key) ? "%" : "R$ milhões";
const scaled = (key, value) => !finite(value) ? null : unit(key) === "%" ? value : value / 1e6;
// O tipo de consolidação já aparece no filtro. Repetir o sufixo quebra as linhas no celular.
// O CSV e o histórico em tabela mantêm o nome oficial completo.
const shortName = row => row.kind === "group" ? row.name.replace(/ - PRUDENCIAL$/, "") : row.name;
const titles = rows => new Set(rows.map(shortName)).size === rows.length
  ? rows.map(shortName) : rows.map(row => shortName(row) + " · " + row.code);
const normalize = text => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

const narrow = matchMedia("(max-width: 700px)");

// Digitar filtra a lista localmente. Só uma opção confirmada altera a análise e o link.
function entitySearch({ el, state, render }, key, label, choices, selected) {
  const list = el("div", { id: key + "-list", role: "listbox", "aria-label": label, hidden: true });
  const input = el("input", {
    id: key, type: "search", role: "combobox", autocomplete: "off", spellcheck: "false",
    "aria-expanded": "false", "aria-autocomplete": "list", "aria-controls": list.id,
    "data-code": selected?.code || "", value: selected ? shortName(selected) + " · " + selected.code : "",
    placeholder: "Buscar por nome ou código",
  });
  const status = el("div", { class: "visually-hidden", role: "status" });
  const aliases = { C0080329: "Banco do Brasil", C0080738: "CEF" };
  const entries = choices.map(row => ({ code: row.code, text: shortName(row) + " · " + row.code,
    search: normalize(row.name + " · " + row.code + " " + (aliases[row.code] || "")) }));
  if (key === "ifdata-compare") entries.unshift({ code: "", text: "Sem comparação", search: "sem comparacao" });
  let matches = [], active = -1;
  function close() {
    input.value = input.defaultValue;
    input.removeAttribute("aria-activedescendant");
    input.setAttribute("aria-expanded", "false");
    list.hidden = true;
    status.textContent = "";
  }
  function choose(item) {
    state[key] = item.code;
    if (state["ifdata-compare"] === state["ifdata-code"]) state["ifdata-compare"] = "";
    close();
    render();
  }
  function highlight(index) {
    if (active >= 0) list.children[active].setAttribute("aria-selected", "false");
    active = index;
    if (index < 0) return input.removeAttribute("aria-activedescendant");
    const option = list.children[index];
    option.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", option.id);
    option.scrollIntoView({ block: "nearest" });
  }
  function show(query) {
    const term = normalize(query);
    matches = entries.filter(item => item.search.includes(term));
    active = -1;
    list.replaceChildren(...matches.map((item, i) => el("div", {
      id: key + "-option-" + i, role: "option", "aria-selected": "false",
      onmousedown: e => e.preventDefault(), onclick: () => choose(item),
    }, item.text)));
    if (!matches.length) list.append(el("div", {}, "Nenhuma instituição encontrada."));
    status.textContent = matches.length ? matches.length + " opções" : "Nenhuma instituição encontrada.";
    input.setAttribute("aria-expanded", "true");
    list.hidden = false;
    // No celular o teclado cobre metade da tela. O campo sobe para a lista caber.
    if (narrow.matches) input.parentElement.scrollIntoView({ block: "start" });
    highlight(matches.length && term ? 0 : matches.findIndex(item => item.code === input.dataset.code));
  }
  input.addEventListener("focus", () => input.select());
  input.addEventListener("click", () => {
    if (list.hidden) { input.select(); show(""); }
  });
  input.addEventListener("input", () => show(input.value));
  input.addEventListener("blur", close);
  input.addEventListener("keydown", e => {
    if (e.key === "Escape") { e.preventDefault(); close(); input.select(); }
    if (e.key === "Enter" && !list.hidden && active >= 0) {
      e.preventDefault();
      choose(matches[active]);
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    if (list.hidden) return show("");
    if (matches.length) highlight((active + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length);
  });
  return el("div", { class: "ifdata-search" }, el("label", { for: key }, label), input, list, status);
}

// O código e o tipo definem o histórico. Cada ponto mantém o nome da época.
function historyOf(rows, selected) {
  const byDate = new Map(rows.filter(row => row.code === selected.code && row.kind === selected.kind
    && row.date <= selected.date).map(row => [row.date, row]));
  const start = monthNumber([...byDate.keys()].sort()[0]);
  const history = [];
  for (let i = start; i <= monthNumber(selected.date); i += 3) {
    const date = monthDate(i);
    history.push(byDate.get(date) ?? { date, code: selected.code, kind: selected.kind, name: null });
  }
  return history;
}

function csvButton(data, histories, { download }) {
  const headers = {
    reference_month: "Mês da data-base", quarter: "Trimestre", code: "Código IFData",
    name: "Entidade na data-base", kind: "Tipo de consolidação",
    profit_brl: "Lucro líquido (R$)", profit_period: "Período do lucro líquido", caveat: "Ressalva",
    source: "Fonte", source_url: "URL da fonte", collected_at: "Coleta",
  };
  const fields = Object.keys(metrics).map(key => {
    const rate = unit(key) === "%";
    const field = key + (rate ? "_pct" : "_brl");
    headers[field] = metrics[key] + (rate ? " (%)" : " (R$)");
    return [key, field];
  });
  const rows = histories.flat().map(row => ({
    reference_month: row.date.slice(0, 7), quarter: quarter(row.date),
    code: row.code, name: row.name, kind: kinds[row.kind],
    ...Object.fromEntries(fields.map(([key, field]) => [field, row[key] ?? null])),
    profit_brl: row.profit ?? null, profit_period: finite(row.profit) ? profitPeriod(row.date) : null, caveat: row.caveat,
    source, source_url: data.source_url, collected_at: data.collected_at,
  }));
  return download("Baixar histórico · CSV", rows, "ifdata-" + rows[0].code + ".csv", undefined, key => headers[key]);
}

function figures(selected, ui) {
  const { el, number } = ui;
  const [first, other] = selected;
  const names = titles(selected);
  const percent = value => finite(value) ? number(value) + "%" : "Indisponível";
  const cards = el("div", { class: "kpis overview-kpis ifdata-cards" });
  for (const [key, label] of Object.entries(rates)) {
    cards.append(el("article", { class: "kpi" }, el("h3", { class: "label" }, label),
      el("div", { class: "value" }, percent(first[key])),
      other ? el("small", {}, names[1] + " · " + percent(other[key])) : null));
  }
  const items = first.date < "2025-03-01" ? capital :
    { ...capital, ...balances, profit: "Lucro líquido · " + profitPeriod(first.date) };
  const table = el("table", {},
    el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "R$ milhões"),
      names.map(name => el("th", { scope: "col", class: "numeric" }, name)))),
    el("tbody", {}, Object.entries(items).map(([key, label]) =>
      el("tr", {}, el("th", { scope: "row" }, label), selected.map(row =>
        el("td", { class: "numeric" }, number(scaled(key, row[key]))))))));
  if (selected.some(row => row.caveat))
    table.tBodies[0].append(el("tr", {}, el("th", { scope: "row" }, "Ressalva"),
      selected.map(row => el("td", {}, row.caveat || "—"))));
  return [cards, el("div", { class: "table-wrap ifdata-figures", tabindex: 0, role: "region",
    "aria-label": "Valores em milhões de reais · " + quarter(first.date) }, table)];
}

function timeline(main, data, selected, ui) {
  const { el, state, select, number, note, message, charts, details, table } = ui;
  const first = selected[0], names = titles(selected);
  const options = first.date < "2025-03-01" ? { ...rates, ...capital } : metrics;
  const toolbar = el("div", { class: "history-toolbar" }, el("h3", {}, "Histórico trimestral"),
    select("ifdata-metric", "Indicador do histórico", Object.entries(options), "basel").querySelector("select"));
  const key = state["ifdata-metric"];
  const label = metrics[key];
  const histories = selected.map(row => historyOf(data.rows, row));
  const chartRows = histories.map(history => Object.hasOwn(balances, key)
    ? history.filter(row => row.date >= "2025-03-01") : history);
  const series = chartRows.map((history, i) => ({
    name: names[i], color: colors[i], unit: unit(key), metric: key,
    rows: history.map(r => ({ date: r.date, reference_period: quarter(r.date), [key]: scaled(key, r[key]) })),
  }));
  const start = chartRows.map(h => h[0].date).sort()[0];
  const period = quarter(start) + " a " + quarter(first.date);
  const scope = source + " · " + kinds[first.kind];
  const plot = el("div", { class: "chart", role: "group", "aria-label": label + " · " + period });
  const panel = el("section", { class: "chart-wrap ifdata-chart" }, toolbar, plot, note(scope + " · " + period + " · " + unit(key)));
  const rows = chartRows.flat().sort((a, b) => b.date.localeCompare(a.date));
  const columns = [
    ["date", "Data-base", quarter], ["code", "Código IFData"], ["name", "Entidade"],
    [key, label + " (" + unit(key) + ")", value => number(scaled(key, value))],
  ];
  if (rows.some(row => row.caveat)) columns.push(["caveat", "Ressalva"]);
  panel.append(details("Ver histórico em tabela", table(rows, columns)));
  main.append(panel, csvButton(data, histories, ui));
  if (series.every(s => !s.rows.some(r => finite(r[key])))) {
    plot.replaceWith(message("Indicador indisponível neste período. Selecione outro para ver o histórico."));
    return;
  }
  charts().then(c => c.drawLines(plot, series, [unit(key)], {
    title: label, source: scope, period, asOf: data.collected_at.slice(0, 10),
  })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico em tabela.", "error"));
  });
}

function technical(data, { el, details, note, link }) {
  const date = data.collected_at.slice(0, 10).split("-").reverse().join("/");
  const panel = details("Detalhes técnicos",
    note("O IFData compara o capital de cada entidade com seus ativos ponderados pelo risco (RWA). O Índice de Basileia usa o Patrimônio de Referência (PR). Os outros dois índices usam o Capital Principal e o Capital Nível I. Esses números isolados não determinam a segurança de uma instituição."),
    note("Os dados de um conglomerado abrangem o grupo consolidado. A comparação considera apenas entidades do mesmo tipo e trimestre. O histórico usa o código e o tipo de consolidação do IFData. Mudanças de tipo podem gerar lacunas. A tabela preserva os nomes de cada época."),
    note("As contas do relatório Resumo começam em março de 2025. O lucro líquido é acumulado desde janeiro ou julho, conforme o semestre. Março e setembro cobrem três meses. Junho e dezembro cobrem seis."),
    note("Valores ausentes aparecem como traços ou lacunas. O CSV preserva todos os indicadores em reais ou em porcentagem, até a data-base selecionada."),
    note("Coleta de " + date + ". O Banco Central divulga os dados em até 60 dias após março, junho e setembro e 90 dias após dezembro. O histórico pode ser revisto."),
    el("div", { class: "actions" }, link("IFData no Banco Central", data.source_url), link("Metodologia do IFData", methodology)));
  panel.className = "technical-details";
  return panel;
}

export function renderIfdata(main, data, ui) {
  const { el, state, select, message } = ui;
  if (!data?.rows?.length) {
    main.append(message("Dados do IFData indisponíveis nesta coleta."));
    return;
  }
  const dates = [...new Set(data.rows.map(row => row.date))].sort().reverse();
  const latest = dates[0];
  const filters = el("div", { class: "ifdata-filters" },
    select("ifdata-date", "Data-base", dates.map(d => [d, quarter(d)]), latest));
  const current = data.rows.filter(r => r.date === state["ifdata-date"]);
  const types = Object.entries(kindOptions).filter(([kind]) => current.some(r => r.kind === kind));
  filters.append(select("ifdata-kind", "Tipo de consolidação", types, "group"));
  const kind = state["ifdata-kind"];
  const choices = current.filter(row => row.kind === kind).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const primary = choices.find(row => row.code === state["ifdata-code"]);
  const first = primary || choices.find(row => row.code === "C0080099") || choices[0];
  const peers = choices.filter(row => row.code !== first.code);
  const other = primary && peers.find(row => row.code === state["ifdata-compare"]);
  const selected = other ? [first, other] : [first];
  filters.append(entitySearch(ui, "ifdata-code", kind === "group" ? "Conglomerado" : "Instituição", choices, first),
    entitySearch(ui, "ifdata-compare", "Comparar com", peers, other));
  main.append(filters);
  if ((state["ifdata-code"] && !primary) || (state["ifdata-compare"] && !other))
    main.append(message("A seleção anterior não está disponível neste recorte. Confira a instituição exibida."));
  state["ifdata-code"] = first.code;
  state["ifdata-compare"] = other?.code ?? "";
  const month = Number(latest.slice(5, 7));
  const deadline = new Date(Date.UTC(Number(latest.slice(0, 4)), month + 3, month === 9 ? 90 : 60));
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
  if (today > deadline.toISOString().slice(0, 10))
    main.append(message("O prazo de divulgação do próximo trimestre já passou. Última data-base disponível no painel: " + quarter(latest) + ".", "alert"));
  main.append(el("div", { class: "summary-range ifdata-summary" },
    el("strong", {}, titles(selected)[0]),
    el("small", {}, source + " · " + quarter(first.date))),
    ...figures(selected, ui));
  timeline(main, data, selected, ui);
  main.append(technical(data, ui));
}
