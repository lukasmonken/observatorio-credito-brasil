import { monthlyRates, parseMoney } from "./calculator.js";
import { monthDate, monthNumber } from "./model.js";

const official = "https://www3.bcb.gov.br/CALCIDADAO/publico/exibirFormCorrecaoValores.do?method=exibirFormCorrecaoValores&aba=";
const shares = [80, 90, 95, 100, 105, 110, 115, 120];
const next = (date, n = 1) => monthDate(monthNumber(date) + n);
const days = (start, end) => Math.round((Date.parse(end) - Date.parse(start)) / 864e5);

// Alíquotas da Lei 11.033/2004, para aplicações feitas a partir de 01/01/2005.
export const taxRate = held => held <= 180 ? 22.5 : held <= 360 ? 20 : held <= 720 ? 17.5 : 15;

// O percentual do CDI incide sobre a taxa de cada dia útil. Um mês tem cerca de 21.
export const cdiShare = (rate, share) => share === 100 ? rate
  : 100 * ((1 + share / 100 * ((1 + rate / 100) ** (1 / 21) - 1)) ** 21 - 1);

// Depósito e resgate no dia 1º. Entram os meses completos entre as duas datas.
export function simulate(value, { cdi, savings, ipca }, start, end, share = 100) {
  let bond = 1, saved = 1, prices = 1;
  const rows = [{ date: start, gross: value, net: value, savings: value, ipca: value, tax: 0 }];
  for (let month = start; month < end; month = next(month)) {
    bond *= 1 + cdiShare(cdi.get(month), share) / 100;
    saved *= 1 + savings.get(month) / 100;
    prices *= 1 + ipca.get(month) / 100;
    const date = next(month), tax = value * (bond - 1) * taxRate(days(start, date)) / 100;
    rows.push({ date, gross: value * bond, tax, net: value * bond - tax, savings: value * saved, ipca: value * prices });
  }
  return rows;
}

export function renderSavings({ main, data, el, note, select, textInput, state, metric, table, details,
  number, month, download, message, charts, colors, series, collectionDate }) {
  const { dates, codes, new_start: newStart, series: values, collected_at } = data.savings;
  const by = (code, from) => new Map(values[code].map((v, i) => [dates[i + dates.indexOf(from)], v]));
  const ipca = new Map(monthlyRates(433, series.get(433) || []).map(r => [r.date, r.rate]));
  // O resgate mais recente é o dia 1º seguinte ao último mês com todas as taxas.
  const ready = dates.filter(d => ipca.has(d)), limit = next(ready.at(-1));
  const field = textInput("savings-value", "Valor aplicado (R$)", "1.000,00");
  Object.assign(field.querySelector("input"), { inputMode: "decimal", autocomplete: "off", maxLength: 20 });
  main.append(el("div", { class: "filters" }, field,
    select("savingsstart", "Depósito no dia 1º de", [...ready].reverse().map(d => [d, month(d)]), next(limit, -12)),
    select("savingsend", "Resgate no dia 1º de", [limit, ...[...ready].reverse().slice(0, -1)].map(d => [d, month(d)]), limit),
    select("savings-share", "CDB paga", shares.map(s => [s, s + "% do CDI"]), 100)));
  const value = parseMoney(state["savings-value"]), start = state.savingsstart, end = state.savingsend, share = Number(state["savings-share"]);
  if (value === null) {
    main.append(message("Informe um valor em reais maior que zero. Exemplo: 1.000,00.", "alert"));
    return;
  }
  if (start >= end) {
    main.append(message("Escolha o depósito antes do resgate.", "alert"));
    return;
  }

  const old = start < newStart, savingsCode = old ? codes.savings_old : codes.savings_new;
  const rows = simulate(value, { cdi: by(codes.cdi, dates[0]), savings: by(savingsCode, old ? dates[0] : newStart), ipca }, start, end, share);
  const last = rows.at(-1), held = days(start, end), tax = taxRate(held);
  const money = v => "R$ " + number(v), gain = v => 100 * (v / value - 1), real = v => 100 * (v / last.ipca - 1);
  const against = v => Math.abs(real(v)) < 0.005 ? "Igual à inflação" : number(Math.abs(real(v))) + "% " + (v > last.ipca ? "acima" : "abaixo") + " da inflação";
  const cdb = "CDB a " + share + "% do CDI", period = "01/" + start.slice(5, 7) + "/" + start.slice(0, 4) + " a 01/" + end.slice(5, 7) + "/" + end.slice(0, 4);
  main.append(el("h3", {}, money(value) + " · " + period),
    el("div", { class: "kpis" },
      metric(cdb + ", após imposto", money(last.net), against(last.net)),
      metric("Poupança", money(last.savings), against(last.savings)),
      metric("Para empatar com a inflação", money(last.ipca), "IPCA de " + number(gain(last.ipca)) + "%")),
    note("Mostra o que já aconteceu, não uma previsão. A poupança é isenta de imposto para pessoas físicas. No CDB, o imposto é de " + number(tax, 1) + "% do rendimento neste prazo."),
    table([
      { name: cdb + ", após imposto", value: last.net }, { name: cdb + ", antes do imposto", value: last.gross },
      { name: "Poupança", value: last.savings }, { name: "Inflação (IPCA)", value: last.ipca },
    ].map(r => ({ ...r, gain: gain(r.value), real: r.name.startsWith("Inflação") ? null : real(r.value) })),
    [["name", "Aplicação"], ["value", "Valor no resgate (R$)", number], ["gain", "Rendimento (%)", number],
      ["real", "Descontada a inflação (%)", number]]));

  const plot = el("div", { class: "chart", role: "group", "aria-label": "Valor em cada data de resgate · " + period });
  main.append(el("section", { class: "chart-wrap" }, el("h3", {}, "Valor em cada data de resgate"), plot,
    note("Banco Central e IBGE · " + period + " · R$. O CDB aparece após o imposto devido em cada data."),
    details("Ver mês a mês", table([...rows].reverse(), [["date", "Resgate no dia 1º de", month], ["net", "CDB após imposto (R$)", number],
      ["savings", "Poupança (R$)", number], ["ipca", "Inflação (R$)", number]]))));
  charts().then(c => c.drawLines(plot, [[cdb, "net"], ["Poupança", "savings"], ["Inflação (IPCA)", "ipca"]]
    .map(([name, metric], i) => ({ name, color: colors[i], unit: "R$", metric, rows })), ["R$"], {
    title: money(value) + " no CDI e na poupança", source: "Banco Central e IBGE", period, asOf: collectionDate(collected_at),
  })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("O gráfico não carregou. Consulte a tabela mês a mês.", "error"));
  });

  const headers = { deposit: "Depósito", withdrawal: "Resgate", cdi_share_pct: "CDB (% do CDI)", cdb_gross_brl: "CDB antes do imposto (R$)",
    tax_brl: "Imposto (R$)", cdb_net_brl: "CDB após imposto (R$)", savings_brl: "Poupança (R$)", ipca_brl: "Corrigido pelo IPCA (R$)", source: "Fonte" };
  const source = "BCB/SGS " + [codes.cdi, savingsCode, 433].join(", ");
  const exported = rows.map(r => ({ deposit: start, withdrawal: r.date, cdi_share_pct: share, cdb_gross_brl: r.gross,
    tax_brl: r.tax, cdb_net_brl: r.net, savings_brl: r.savings, ipca_brl: r.ipca, source }));
  const panel = details("Detalhes técnicos",
    note("Depósito e resgate são sempre no dia 1º, a data de aniversário da poupança nesta conta. Contam só os meses completos entre as duas datas."),
    note(old ? "Este depósito segue a regra antiga da poupança, de até 03/05/2012: 0,5% ao mês mais a TR."
      : "Este depósito segue a regra atual da poupança, em vigor desde 04/05/2012. Com a meta da Selic acima de 8,5% ao ano, rende 0,5% ao mês mais a TR. Com a meta em 8,5% ou menos, rende 70% da Selic mais a TR."),
    note("O imposto do CDB é cobrado sobre o rendimento, conforme o prazo: 22,5% até 180 dias, 20% de 181 a 360, 17,5% de 361 a 720 e 15% acima de 720. Resgates com menos de 30 dias também pagam IOF, que não entra na conta."),
    note("LCI e LCA emitidas até 31/12/2026 são isentas de imposto para pessoas físicas. Para elas, use o valor antes do imposto. As emitidas a partir de 01/01/2027 pagam 5% do rendimento, conforme a Lei 15.588/2026. Taxas e custos da instituição não entram na conta."),
    note("O CDI usa a taxa acumulada em cada mês. O resultado pode diferir em centavos da Calculadora do Cidadão, que usa a taxa de cada dia."),
    el("div", { class: "actions" }, el("a", { href: official + "5", target: "_blank", rel: "noopener" }, "Conferir CDI no Banco Central"),
      el("a", { href: official + "3", target: "_blank", rel: "noopener" }, "Conferir poupança no Banco Central")));
  panel.className = "technical-details";
  main.append(download("Baixar simulação · CSV", exported, "cdi-poupanca.csv", undefined, key => headers[key]), panel);
}
