import { parseMoney } from "./calculator.js";
import { average, growth } from "./goal.js";
import { cdiShare } from "./savings.js";
import { amount, span, toolKit } from "./tool-kit.js";

const shares = [80, 90, 95, 100, 105, 110, 115, 120], longest = 600;

// Depósitos iguais, o primeiro hoje. Devolve o mês em que o valor líquido chega à meta.
export function reservePlan(goal, initial, deposit, rate) {
  const rows = [{ n: 0, saved: initial, value: initial }];
  let sum = 0;
  while (rows.at(-1).value < goal - 0.005 && rows.length <= longest) {
    const n = rows.length, factor = growth(rate, n, true);
    sum += factor;
    rows.push({ n, saved: initial + deposit * n, value: initial * factor + deposit * sum });
  }
  return { rows, months: rows.at(-1).value < goal - 0.005 ? null : rows.length - 1 };
}

export function renderReserve(ui) {
  const { main, data, el, note, select, state, metric, table, details, number, month, collectionDate } = ui;
  const { typed, money, stop, plot, finish } = toolKit(ui);
  const { dates, codes, series, collected_at } = data.goal_rates;
  main.append(el("div", { class: "filters" }, typed("reserve-spend", "Gastos essenciais por mês (R$)", "2.500,00"),
    select("reserve-cover", "Quantos meses cobrir", [3, 6, 9, 12, 18, 24].map(n => [n, n + " meses"]), 6)),
  el("div", { class: "filters" }, typed("reserve-initial", "Já tem guardado (R$, opcional)", ""), typed("reserve-deposit", "Quanto guarda por mês (R$)", "500,00"),
    select("reserve-share", "Aplicação paga", shares.map(s => [s, s + "% do CDI"]), 100)));
  const spend = parseMoney(state["reserve-spend"]), initial = amount(state["reserve-initial"]), deposit = parseMoney(state["reserve-deposit"]);
  if ([spend, initial, deposit].includes(null)) return stop("Informe valores em reais. Exemplo: 2.500,00.");

  const cover = Number(state["reserve-cover"]), share = Number(state["reserve-share"]), goal = spend * cover;
  const rate = average(series[codes.cdi].slice(-12).map(r => cdiShare(r, share)));
  const chosen = reservePlan(goal, initial, deposit, rate), last = chosen.rows.at(-1), time = p => p.months === null ? "Mais de 50 anos" : p.months ? span(p.months) : "Já tem";
  main.append(el("h3", {}, "Reserva para " + cover + " meses"),
    el("div", { class: "kpis" }, metric("Quanto guardar", money(goal), cover + " meses de " + money(spend)),
      metric("Falta juntar", money(Math.max(0, goal - initial)), initial ? "O que tem cobre " + number(initial / spend, 1) + (initial / spend < 2 ? " mês" : " meses") : "Nada guardado ainda"),
      metric("Tempo até lá", time(chosen), chosen.months ? "Guardando " + money(deposit) + " por mês" : chosen.months === null ? "Aumente o valor por mês" : "A reserva está completa")),
    note("Quem tem emprego estável costuma mirar de 3 a 6 meses. Quem trabalha por conta própria ou tem renda que varia, de 6 a 12."),
    note("Some só o que não dá para cortar: moradia, comida, contas, transporte, remédios e escola."));
  const options = [...new Set([3, 6, 12, cover])].sort((a, b) => a - b).map(n => ({ n: n + " meses", goal: spend * n, time: time(reservePlan(spend * n, initial, deposit, rate)) }));
  main.append(el("div", { class: "jobs-table" }, table(options, [["n", "Reserva para"], ["goal", "Quanto guardar (R$)", number], ["time", "Tempo até lá"]])));

  if (chosen.months) plot({ title: "Caminho até a reserva", period: span(chosen.months), caption: "Simulação com taxas do Banco Central, após o imposto · R$",
    lines: [["Valor aplicado", "value"], ["Total guardado", "saved"]], source: "Simulação com taxas do Banco Central", elapsedUnit: "Mês", axisTitle: "Meses", asOf: collectionDate(collected_at),
    rows: chosen.rows.slice(1).map(r => ({ ...r, date: String(r.n), reference_period: "Mês " + r.n })),
    more: details("Ver mês a mês", table(chosen.rows, [["n", "Mês", v => number(v, 0)], ["saved", "Total guardado (R$)", number], ["value", "Valor aplicado (R$)", number]])) });
  main.append(note("Deixe a reserva onde possa sacar no mesmo dia e sem perder valor, como CDB com liquidez diária, Tesouro Selic ou poupança."));

  finish("reserva-de-emergencia", { month: "Mês", saved_brl: "Total guardado (R$)", value_brl: "Valor aplicado (R$)", goal_brl: "Meta (R$)" },
    chosen.rows.map(r => ({ month: r.n, saved_brl: r.saved, value_brl: r.value, goal_brl: goal })),
    "Os depósitos são iguais e no início de cada mês, o primeiro hoje. O rendimento é a média de " + month(dates.at(-12)) + " a " + month(dates.at(-1)) + ": " + number(rate, 4) + "% ao mês, antes do imposto. Os juros futuros podem ser diferentes.",
    "O valor aplicado já desconta o imposto de renda do CDB, de 22,5% a 15% do rendimento conforme o prazo de cada depósito.",
    "A meta não é corrigida pela inflação. Revise os gastos uma vez por ano." + (last.value > goal ? " No último mês, o valor pode passar um pouco da meta." : ""));
}
