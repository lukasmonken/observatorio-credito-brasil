import { accountingChange } from "./credit-context.js";

const segments = { Total: "Famílias e empresas", PF: "Pessoas físicas", PJ: "Empresas" };
const sourceURL = code => "https://api.bcb.gov.br/dados/serie/bcdata.sgs." + code + "/dados?formato=json";
const one = number => value => number(value, 1);

// Uma linha por mês. O Brasil é a soma dos 27 estados, com a inadimplência ponderada pelo saldo.
export function placeHistory({ dates, places, series }, id, segment) {
  const members = id === "BR" ? places.filter(p => p.region) : places.filter(p => p.id === id);
  const states = places.filter(p => p.region);
  const sum = (items, i, value) => items.reduce((total, p) => total + value(p, i), 0);
  const balance = (p, i) => series[p.balance[segment]][i];
  const arrears = (p, i) => balance(p, i) * series[p.default[segment]][i];
  const rows = dates.map((date, i) => {
    const total = sum(members, i, balance);
    return { date, balance: total / 1000, share: 100 * total / sum(states, i, balance),
      default: members.length === 1 ? series[members[0].default[segment]][i] : sum(members, i, arrears) / total };
  });
  return rows.map((row, i) => ({ ...row,
    growth: i >= 12 ? 100 * (row.balance / rows[i - 12].balance - 1) : null,
    change: i >= 12 ? row.default - rows[i - 12].default : null }));
}

export function renderCreditStates({ main, data, el, note, select, state, metric, table, details,
  number, month, download, message, charts, colors, collectionDate }) {
  const dataset = data.credit_states, { dates, places } = dataset;
  const states = places.filter(p => p.region), regions = places.filter(p => !p.region);
  main.append(el("div", { class: "filters" },
    select("states-segment", "Para quem", Object.entries(segments), "Total"),
    select("states-date", "Referência", [...dates].reverse().map(d => [d, month(d)]))));
  const segment = state["states-segment"], i = dates.indexOf(state["states-date"]);
  const regionName = Object.fromEntries(regions.map(r => [r.id.slice(2), r.name]));
  const history = Object.fromEntries(["BR", ...places.map(p => p.id)].map(id => [id, placeHistory(dataset, id, segment)]));
  const at = p => ({ name: p.name, region: regionName[p.region], ...history[p.id][i] });
  const byArrears = (a, b) => b.default - a.default || a.name.localeCompare(b.name, "pt-BR");
  const rows = states.map(at).sort(byArrears), brazil = history.BR[i];
  const signed = (value, digits, unit) => value == null ? "" : (value > 0 ? "+" : "") + number(value, digits) + unit + " em 12 meses";
  const columns = [["default", "Inadimplência (%)", number], ["balance", "Saldo (R$ bi)", one(number)],
    ["share", "Parte do Brasil (%)", one(number)], ["growth", "Saldo em 12 meses (%)", one(number)],
    ["change", "Inadimplência em 12 meses (p.p.)", number]];

  main.append(el("h3", {}, "Crédito por estado · " + segments[segment].toLowerCase() + " · " + month(dates[i])),
    el("div", { class: "kpis" },
      metric("Saldo no Brasil", "R$ " + number(brazil.balance / 1000, 2) + " tri", signed(brazil.growth, 1, "%")),
      metric("Maior inadimplência", number(rows[0].default) + "%", rows[0].name),
      metric("Menor inadimplência", number(rows.at(-1).default) + "%", rows.at(-1).name)),
    note("Inadimplência é a parte da dívida com atraso acima de 90 dias. No Brasil, " + number(brazil.default) +
      "%. O saldo é o total que falta pagar, sem descontar a inflação. Estados mais populosos tendem a ter saldo maior."),
    el("div", { class: "states-table" }, table(rows, [["name", "Estado"], ...columns]),
      details("Ver por região", table(regions.map(at).sort(byArrears), [["name", "Região"], ...columns]))));

  main.append(el("div", { class: "filters" },
    select("states-place", "Estado ou região", [...states, ...regions].map(p => [p.id, p.region ? p.name : "Região " + p.name]), "SP"),
    select("states-metric", "Medida do histórico", [["default", "Inadimplência"], ["balance", "Saldo"], ["growth", "Saldo em 12 meses"]])));
  const place = places.find(p => p.id === state["states-place"]), key = state["states-metric"];
  const [label, unit] = { default: ["Inadimplência", "%"], balance: ["Saldo", "R$ bilhões"], growth: ["Saldo em 12 meses", "%"] }[key];
  const from = key === "growth" ? 12 : 0, name = (place.region ? "" : "Região ") + place.name;
  const lines = [[name, history[place.id]], ...(key === "balance" ? [] : [["Brasil", history.BR]])]
    .map(([title, values]) => [title, values.slice(from, i + 1)]);
  const title = label + " · " + name + " · " + segments[segment].toLowerCase();
  if (!lines[0][1].length) main.append(message("Sem 12 meses anteriores nesta referência. Escolha um mês mais recente."));
  else {
    const period = month(dates[from]) + " a " + month(dates[i]);
    const source = "BCB/SGS " + (key === "default" ? place.default[segment] : place.balance[segment]);
    const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
    const panel = el("section", { class: "chart-wrap" }, el("h3", {}, title), plot, note(source + " · " + period + " · " + unit));
    const marker = key === "default" && dates[i] >= accountingChange.date ? accountingChange : undefined;
    if (marker) panel.append(el("a", { class: "methodology-break", href: marker.source, target: "_blank", rel: "noopener" },
      marker.label + " · A comparação da inadimplência entre períodos requer cautela."));
    panel.append(details("Ver histórico em tabela", table(lines[0][1].map((row, j) => ({
      date: row.date, value: row[key], brazil: lines[1]?.[1][j][key] })).reverse(),
      [["date", "Referência", month], ["value", name + " (" + unit + ")", number],
        ...(lines[1] ? [["brazil", "Brasil (" + unit + ")", number]] : [])])));
    main.append(panel);
    charts().then(c => c.drawLines(plot, lines.map(([title, values], j) => ({
      name: title, color: colors[j], unit, metric: key, rows: values, methodologyBreak: !!marker })), [unit], {
      title, source, period, asOf: collectionDate(dataset.collected_at), methodologyBreak: marker,
    })).catch(() => {
      if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico em tabela.", "error"));
    });
  }

  const headers = { date: "Competência", segment: "Segmento", level: "Nível", id: "Sigla", place: "Localidade",
    balance_million_brl: "Saldo (R$ milhões)", share_pct: "Parte do Brasil (%)", balance_12m_pct: "Saldo em 12 meses (%)",
    default_pct: "Inadimplência (%)", default_12m_pp: "Inadimplência em 12 meses (p.p.)",
    balance_sgs: "SGS saldo", default_sgs: "SGS inadimplência", source: "Fonte", collected_at: "Coleta" };
  const exported = dates.slice(0, i + 1).flatMap((date, j) => places.map(p => {
    const r = history[p.id][j];
    return { date, segment, level: p.region ? "Estado" : "Região", id: p.id.replace("R-", ""), place: p.name,
      balance_million_brl: dataset.series[p.balance[segment]][j], share_pct: r.share, balance_12m_pct: r.growth,
      default_pct: r.default, default_12m_pp: r.change, balance_sgs: p.balance[segment], default_sgs: p.default[segment],
      source: "BCB/SGS", collected_at: dataset.collected_at };
  }));
  const panel = details("Detalhes técnicos",
    note("Saldo das operações de crédito do Sistema Financeiro Nacional no fim do mês, em reais correntes. A inadimplência é a parcela do saldo em operações com atraso acima de 90 dias."),
    note("Brasil é a soma dos 27 estados. A inadimplência é ponderada pelo saldo. Esse total difere um pouco do saldo nacional mostrado em Juros e crédito, que vem de outra série do Banco Central."),
    note("O CSV traz os estados e as regiões de janeiro de 2012 até a referência escolhida. Coleta em " +
      collectionDate(dataset.collected_at).split("-").reverse().join("/") + "."),
    el("h4", {}, "Séries de " + name), el("div", { class: "actions" },
      [["Saldo", place.balance[segment]], ["Inadimplência", place.default[segment]]].map(([text, code]) =>
        el("a", { href: sourceURL(code), target: "_blank", rel: "noopener" }, text + " · SGS " + code))));
  panel.className = "technical-details";
  main.append(download("Baixar estados e regiões · CSV", exported,
    "credito-por-estado-" + segment + "-" + dates[i].slice(0, 7) + ".csv", undefined, k => headers[k]), panel);
}
