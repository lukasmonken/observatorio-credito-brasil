import { colors, finite, monthDate, monthNumber } from "./model.js";
import { historyStart, inflationHistory } from "./inflation-history.js";

export const indexes = [["433", "IPCA"], ["188", "INPC"], ["189", "IGP-M"]];
const official = "https://www3.bcb.gov.br/CALCIDADAO/publico/exibirFormCorrecaoValores.do?method=exibirFormCorrecaoValores";

// Aceita "1.500,50", "1500,50" e "1500.50". Retorna null quando não é um valor positivo.
export function parseMoney(text) {
  const clean = String(text ?? "").replace(/[R$\s]/g, "");
  if (!/^\d[\d.,]*$/.test(clean)) return null;
  const plain = clean.includes(",") ? clean.replaceAll(".", "").replace(",", ".")
    : /^\d{1,3}(\.\d{3})+$/.test(clean) ? clean.replaceAll(".", "") : clean;
  const value = Number(plain);
  return Number.isFinite(value) && value > 0 && value <= 1e12 ? value : null;
}

// Meses antigos fixos, seguidos da coleta atual. Para na primeira lacuna.
export function monthlyRates(code, current) {
  const rates = inflationHistory[code].map((rate, i) => ({ date: monthDate(monthNumber(historyStart) + i), rate }));
  for (const { date, original } of current) {
    if (date <= rates.at(-1).date) continue;
    if (monthNumber(date) !== monthNumber(rates.at(-1).date) + 1 || !finite(original) || original <= -100) break;
    rates.push({ date, rate: original });
  }
  return rates;
}

// Mesma regra da Calculadora do Cidadão: entram as taxas do mês inicial e do mês final.
export function correct(value, rates, start, end) {
  let factor = 1;
  return rates.filter(r => r.date >= start && r.date <= end).map(({ date, rate }) => {
    factor *= 1 + rate / 100;
    return { date, rate, accumulated: 100 * (factor - 1), value: value * factor };
  });
}

export function renderCalculator(main, data, ui) {
  const { el, state, series, select, textInput, metric, month, number, note, message, details, charts, table, download, link } = ui;
  const money = value => "R$ " + number(value);
  const field = textInput("calculator-value", "Valor (R$)", "1.000,00");
  Object.assign(field.querySelector("input"), { inputMode: "decimal", autocomplete: "off", maxLength: 20 });
  const controls = el("div", { class: "filters" }, field,
    select("calculator-index", "Índice", indexes, "433"));
  main.append(controls);
  const code = Number(state["calculator-index"]), name = indexes.find(([key]) => Number(key) === code)[1];
  const rates = monthlyRates(code, series.get(code) || []);
  const options = [...rates].reverse().map(r => [r.date, month(r.date)]);
  controls.append(select("calculatorstart", "Mês inicial", options, rates.at(-12).date),
    select("calculatorend", "Mês final", options, rates.at(-1).date));
  const value = parseMoney(state["calculator-value"]), start = state.calculatorstart, end = state.calculatorend;
  if (value === null) {
    main.append(message("Informe um valor em reais maior que zero. Exemplo: 1.500,00.", "alert"));
    return;
  }
  if (start > end) {
    main.append(message("Escolha o mês inicial antes do final ou no mesmo mês.", "alert"));
    return;
  }
  const rows = correct(value, rates, start, end), last = rows.at(-1), factor = last.value / value;
  const period = month(start) + " a " + month(end), years = rows.length / 12;
  main.append(el("h3", {}, money(value) + " corrigidos pelo " + name + " · " + period),
    el("div", { class: "kpis" },
      metric("Valor corrigido", money(last.value), (last.value < value ? "" : "+") + number(last.value - value) + " reais"),
      metric(name + " no período", number(last.accumulated) + "%", rows.length + (rows.length === 1 ? " mês" : " meses")),
      metric("Média por ano", years >= 1 ? number(100 * (factor ** (1 / years) - 1)) + "%" : "—",
        years >= 1 ? "Taxa composta" : "Só a partir de 12 meses")),
    note("O cálculo inclui a inflação do mês inicial e a do mês final, como na Calculadora do Cidadão do Banco Central. Não inclui juros, multa nem impostos."));

  const others = indexes.map(([key, label]) => {
    const available = monthlyRates(Number(key), series.get(Number(key)) || []);
    const result = available.at(-1).date >= end ? correct(value, available, start, end).at(-1) : null;
    return { label, accumulated: result?.accumulated ?? null, value: result?.value ?? null };
  });
  main.append(table(others, [["label", "Índice"], ["value", "Valor corrigido (R$)", number], ["accumulated", "No período (%)", number]]));

  if (rows.length > 1) {
    const plot = el("div", { class: "chart", role: "group", "aria-label": "Valor corrigido pelo " + name + " · " + period });
    const source = "BCB/SGS " + code;
    main.append(el("section", { class: "chart-wrap" }, el("h3", {}, "Valor corrigido mês a mês"), plot, note(source + " · " + period + " · R$")));
    charts().then(c => c.drawLines(plot, [{ name: "Valor corrigido", color: colors[0], unit: "R$", metric: "value", rows }], ["R$"], {
      title: money(value) + " corrigidos pelo " + name, source, period, asOf: data.manifest.as_of,
    })).catch(() => {
      if (plot.isConnected) plot.replaceChildren(message("O gráfico não carregou. Confira a tabela abaixo.", "error"));
    });
  }
  const headers = { date: "Mês", index: "Índice", rate_pct: "No mês (%)", accumulated_pct: "Acumulado (%)", value_brl: "Valor corrigido (R$)", source: "Fonte" };
  const exported = rows.map(r => ({ date: r.date, index: name, rate_pct: r.rate, accumulated_pct: r.accumulated, value_brl: r.value, source: "BCB/SGS " + code }));
  const panel = details("Detalhes técnicos",
    note("O fator de correção é " + number(factor, 7) + ". Ele multiplica 1 + a taxa de cada mês, do inicial ao final."),
    note("IPCA e INPC reproduzem a Calculadora do Cidadão. No IGP-M pode haver uma pequena diferença, porque o Banco Central usa o índice com mais casas decimais."),
    note("O IPCA é a inflação oficial. O INPC acompanha famílias com renda de um a cinco salários mínimos. O IGP-M é comum em contratos de aluguel. Contratos e decisões judiciais podem usar outro índice ou outra regra para os meses. Confira o texto antes de usar o resultado."),
    note("O cálculo começa em julho de 1994, com o real. Valores em moedas anteriores não são convertidos."),
    el("div", { class: "actions" }, link("Calculadora do Cidadão", official),
      link(name + " · SGS " + code, data.catalog.find(s => s.code === code).source_url)));
  panel.className = "technical-details";
  main.append(details("Ver mês a mês", table([...rows].reverse(), [["date", "Mês", month], ["rate", "No mês (%)", number],
    ["accumulated", "Acumulado (%)", number], ["value", "Valor corrigido (R$)", number]])),
  download("Baixar cálculo · CSV", exported, "correcao-" + name.toLowerCase() + ".csv", undefined, key => headers[key]), panel);
}
