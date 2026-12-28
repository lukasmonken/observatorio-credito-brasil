// Conversor de moedas pela cotação de fechamento do Banco Central (PTAX, venda).
import { parseMoney } from "./calculator.js";
import { toolKit } from "./tool-kit.js";

// Código, nome na lista, símbolo, singular e plural.
const list = [
  ["BRL", "Real", "R$", "real", "reais"], ["USD", "Dólar dos EUA", "US$", "dólar", "dólares"], ["EUR", "Euro", "€", "euro", "euros"],
  ["GBP", "Libra esterlina", "£", "libra", "libras"], ["JPY", "Iene japonês", "¥", "iene", "ienes"],
  ["CHF", "Franco suíço", "CHF", "franco suíço", "francos suíços"], ["CAD", "Dólar canadense", "CAD", "dólar canadense", "dólares canadenses"],
  ["AUD", "Dólar australiano", "AUD", "dólar australiano", "dólares australianos"], ["SEK", "Coroa sueca", "SEK", "coroa sueca", "coroas suecas"],
  ["NOK", "Coroa norueguesa", "NOK", "coroa norueguesa", "coroas norueguesas"], ["DKK", "Coroa dinamarquesa", "DKK", "coroa dinamarquesa", "coroas dinamarquesas"],
];
export const currencies = new Map(list.map(([code, name, symbol, one, many]) => [code, { code, name, symbol, one, many }]));
const spans = [["1", "1 ano"], ["5", "5 anos"], ["10", "10 anos"], ["all", "Desde 1999"]];
const day = date => date.split("-").reverse().join("/");

// Último dia com cotação na base até a data pedida. Fim de semana, feriado e dia incompleto na fonte usam o anterior.
export function quoteDay(dates, date) {
  let low = 0, high = dates.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (dates[middle] <= date) low = middle + 1; else high = middle;
  }
  return low - 1;
}

// Mesma data, meses antes. O dia 31 vira o último dia do mês quando preciso.
export function monthsBefore(date, months) {
  const [year, month, dayOfMonth] = date.split("-").map(Number);
  const last = new Date(Date.UTC(year, month - months, 0));
  last.setUTCDate(Math.min(dayOfMonth, last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}

// Quanto vale uma unidade de `from` em `to`. Entre duas moedas estrangeiras, a conta passa pelo real.
export function exchange({ codes, series }, from, to, i) {
  const value = code => code === "BRL" ? 1 : series[codes[code]][i];
  return value(from) / value(to);
}

export function renderExchange(ui) {
  const { main, data, el, note, select, state, metric, table, details, number, render, collectionDate } = ui;
  const { typed, stop, plot, finish, links } = toolKit(ui);
  const base = data.exchange_rates, { dates, collected_at } = base, first = dates[0], latest = dates.at(-1);
  const options = [...currencies.values()].map(c => [c.code, c.name]);
  // Sem uma data escolhida, o link acompanha a cotação mais recente.
  if (!(state["fx-date"] >= first && state["fx-date"] < latest)) delete state["fx-date"];
  const wanted = state["fx-date"] || latest;
  const pick = event => {
    const value = event.target.value;
    // Um ano digitado pela metade ainda não é uma data do período.
    if (value === wanted || (value && !(value >= first && value <= latest))) return;
    state["fx-date"] = value || latest;
    render();
  };
  main.append(el("div", { class: "filters" }, typed("fx-value", "Valor", "100,00"), select("fx-from", "De", options, "USD"), select("fx-to", "Para", options, "BRL")),
    el("div", { class: "filters" }, el("label", { for: "fx-date" }, "Data da cotação",
      el("input", { id: "fx-date", type: "date", "aria-label": "Data da cotação", value: wanted, min: first, max: latest, onchange: pick,
        onblur: event => { if (!(event.target.value >= first && event.target.value <= latest)) event.target.value = wanted; } })),
    select("fx-window", "Período do gráfico", spans, "1")),
    el("div", { class: "actions" }, el("button", { type: "button", id: "fx-swap", onclick: () => {
      [state["fx-from"], state["fx-to"]] = [state["fx-to"], state["fx-from"]];
      render();
    } }, "Inverter moedas")));
  const value = parseMoney(state["fx-value"]), from = currencies.get(state["fx-from"]), to = currencies.get(state["fx-to"]);
  if (value === null) return stop("Informe o valor em números. Exemplo: 100,00.");
  if (from === to) return stop("Escolha duas moedas diferentes.");

  const at = quoteDay(dates, wanted), used = dates[at], rate = exchange(base, from.code, to.code, at);
  const money = (v, c) => c.symbol + "\u00a0" + number(v), exact = v => number(v, v < 0.1 ? 6 : 4);
  const past = months => {
    const date = monthsBefore(used, months), i = quoteDay(dates, date);
    return i < 0 ? null : { months, date: dates[i], rate: exchange(base, from.code, to.code, i) };
  };
  const year = past(12), change = year && 100 * (rate / year.rate - 1);
  main.append(el("h3", {}, money(value, from) + " em " + to.many),
    el("div", { class: "kpis" }, metric("Valor em " + to.many, money(value * rate, to), "Cotação de " + day(used)),
      metric("Um " + from.one, to.symbol + "\u00a0" + exact(rate), "Fechamento do dia"),
      metric("Em 12 meses", year ? (change > 0 ? "+" : "") + number(change, 1) + "%" : "—",
        year ? "Em " + day(year.date) + ", o mesmo valor dava " + money(value * year.rate, to) : "Sem cotação um ano antes")),
    ...(used === wanted ? [] : [note("O site não tem a cotação de " + day(wanted) + ". Vale a do dia útil anterior com dados, " + day(used) + ".")]),
    note((state["fx-date"] ? "" : "É a cotação mais recente do site. ") + "Bancos, cartões e casas de câmbio cobram mais do que a cotação oficial e somam o IOF."));

  // Moedas de valor baixo aparecem por 100 unidades, para o gráfico não arredondar demais.
  const per = rate < 1 ? 100 : 1, years = state["fx-window"], begin = years === "all" ? first : monthsBefore(used, 12 * Number(years));
  const rows = [];
  for (let i = Math.max(0, quoteDay(dates, begin)); i <= at; i++) rows.push({ date: dates[i], reference_period: day(dates[i]), quote: per * exchange(base, from.code, to.code, i) });
  const title = (per === 1 ? from.name : "100 " + from.many) + " em " + to.many;
  plot({ title, period: day(rows[0].date) + " a " + day(used), unit: per === 1 ? to.symbol + "/" + from.symbol : to.symbol, lines: [[title, "quote"]], rows, source: "Banco Central · PTAX",
    asOf: collectionDate(collected_at), caption: "Banco Central · Cotação de fechamento para venda, em dias úteis." });

  const compared = [1, 6, 12, 60, 120, 240].map(past).filter(Boolean);
  if (compared.length) main.append(el("h3", {}, "O mesmo valor em outras datas"), el("div", { class: "jobs-table" }, table([{ date: used, rate }, ...compared]
    .map(r => ({ ...r, total: value * r.rate })), [["date", "Data", day], ["rate", "Cotação (" + to.symbol + ")", exact], ["total", "Valor (" + to.symbol + ")", number]])));

  finish("conversor-de-moedas", { date: "Data", from: "De", to: "Para", rate: "Cotação", amount: "Valor informado", converted: "Valor convertido", source: "Fonte", collected_at: "Coleta" },
    rows.map(r => ({ date: r.date, from: from.code, to: to.code, rate: r.quote / per, amount: value, converted: value * r.quote / per, source: "BCB · PTAX", collected_at })),
    "A PTAX é a média das cotações que o Banco Central apura com os bancos ao longo do dia. O site usa a de venda, no fechamento.",
    "Entre duas moedas estrangeiras, a conta passa pelo real. O resultado pode diferir um pouco da cotação direta entre elas.",
    "O histórico começa em " + day(first) + ". A cotação do dia entra depois da coleta, à tarde, de segunda a sexta. Não é em tempo real. Coleta em " + day(collectionDate(collected_at)) + ".",
    links(["Cotações no Banco Central", "https://www.bcb.gov.br/estabilidadefinanceira/historicocotacoes"]));
}
