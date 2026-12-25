import { parseMoney } from "./calculator.js";
import { parseRate } from "./loan.js";
import { colors } from "./model.js";

const official = "https://www3.bcb.gov.br/CALCIDADAO/publico/exibirFormFinanciamentoPrestacoesFixas.do?method=exibirFormFinanciamentoPrestacoesFixas";
const longest = 480;

export function parseCount(text) {
  const clean = String(text ?? "").trim(), n = Number(clean);
  return /^\d{1,3}$/.test(clean) && n >= 1 && n <= longest ? n : null;
}

// Valor hoje das últimas `count` parcelas de um contrato com `left` a vencer. A próxima vence em um mês.
export function prepay(payment, rate, left, count) {
  let today = 0;
  for (let n = left - count + 1; n <= left; n++) today += payment / (1 + rate / 100) ** n;
  const future = payment * count;
  return { count, today, future, saved: future - today, share: 100 * (future - today) / future };
}

export function renderPrepay({ main, el, note, textInput, state, metric, table, details, number, download, message, charts }) {
  const typed = (key, label, initial) => {
    const field = textInput(key, label, initial);
    Object.assign(field.querySelector("input"), { inputMode: "decimal", autocomplete: "off", maxLength: 20 });
    return field;
  };
  const controls = el("div", { class: "filters" }, typed("prepay-payment", "Valor da parcela (R$)", "500,00"),
    typed("prepay-rate", "Juros do contrato (% ao mês)", "2,00"),
    typed("prepay-left", "Parcelas que faltam", "24"), typed("prepay-count", "Quantas antecipar", "6"));
  main.append(controls);
  const payment = parseMoney(state["prepay-payment"]), rate = parseRate(state["prepay-rate"]), left = parseCount(state["prepay-left"]);
  if (payment === null) {
    main.append(message("Informe a parcela em reais, com valor maior que zero. Exemplo: 500,00.", "alert"));
    return;
  }
  if (rate === null) {
    main.append(message("Informe os juros do contrato em % ao mês, acima de 0 e até 50. Exemplo: 2,00.", "alert"));
    return;
  }

  const wanted = parseCount(state["prepay-count"]);
  if (left === null || wanted === null) {
    main.append(message("Informe as parcelas em números inteiros, de 1 a " + longest + ".", "alert"));
    return;
  }
  // Pedir mais parcelas do que faltam é o mesmo que quitar.
  const count = Math.min(wanted, left);

  const money = v => "R$ " + number(v), plural = n => n + (n === 1 ? " parcela" : " parcelas");
  const all = Array.from({ length: left }, (_, i) => prepay(payment, rate, left, i + 1)), chosen = all[count - 1];
  main.append(el("h3", {}, count === left ? "Quitar " + plural(left) + " de " + money(payment)
    : "Antecipar " + (count === 1 ? "a última parcela" : "as últimas " + plural(count)) + " de " + money(payment)),
  el("div", { class: "kpis" },
    metric("Paga hoje", money(chosen.today), "Em vez de " + money(chosen.future)),
    metric("Economia nos juros", money(chosen.saved), number(chosen.share, 1) + "% do valor dessas parcelas"),
    metric("Parcelas que sobram", String(left - count), count === left ? "Dívida quitada" : "Uma por mês, sem mudar o valor")),
  note("Conta válida para contratos com juros prefixados e parcelas iguais, em dia. Supõe que a próxima parcela vence daqui a um mês. As últimas parcelas têm o maior desconto, porque são as que mais demorariam a vencer. Para quitar, repita em “Quantas antecipar” o número de parcelas que faltam."));

  const options = [...new Set([1, 3, 6, 12, 24, 36, 48, 60, count, left])].filter(n => n <= left).sort((a, b) => a - b);
  main.append(el("div", { class: "jobs-table" }, table(options.map(n => ({ ...all[n - 1], name: n === left ? "Todas (" + n + ")" : plural(n) })), [["name", "Antecipar"],
    ["today", "Paga hoje (R$)", number], ["saved", "Economia (R$)", number], ["share", "Desconto (%)", v => number(v, 1)], ["future", "Valor das parcelas (R$)", number]])));

  const title = "Quanto custa antecipar", period = "1 a " + plural(left);
  const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
  main.append(el("section", { class: "chart-wrap" }, el("h3", {}, title), plot,
    note("A distância entre as linhas é a economia. Contagem a partir da última parcela · R$"),
    details("Ver todas as opções", table(all, [["count", "Antecipar", n => number(n, 0)], ["today", "Paga hoje (R$)", number], ["saved", "Economia (R$)", number]]))));
  charts().then(c => c.drawLines(plot, [["Valor das parcelas", "future"], ["Paga hoje", "today"]].map(([name, metric], i) => ({
    name, color: colors[i], unit: "R$", metric, rows: all.map(r => ({ ...r, date: String(r.count), reference_period: plural(r.count) })) })), ["R$"], {
    title, source: "Simulação com os juros informados", period, elapsedUnit: "Parcela", axisTitle: "Parcelas antecipadas",
  })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("O gráfico não carregou. Consulte as opções em tabela.", "error"));
  });

  const headers = { payment_brl: "Parcela (R$)", rate_pct_month: "Juros (% a.m.)", left: "Parcelas que faltam", count: "Parcelas antecipadas",
    today_brl: "Paga hoje (R$)", future_brl: "Valor das parcelas (R$)", saved_brl: "Economia (R$)", discount_pct: "Desconto (%)" };
  const exported = all.map(r => ({ payment_brl: payment, rate_pct_month: rate, left, count: r.count, today_brl: r.today,
    future_brl: r.future, saved_brl: r.saved, discount_pct: r.share }));
  const panel = details("Detalhes técnicos",
    note("Cada parcela antecipada é trazida para hoje pela taxa de juros do contrato: parcela ÷ (1 + taxa)^meses até o vencimento. Para quitar tudo, é a mesma conta da Calculadora do Cidadão, do Banco Central."),
    note("O Código de Defesa do Consumidor (art. 52, § 2º) garante a redução proporcional dos juros a quem antecipa o pagamento, no todo ou em parte. A Resolução CMN 5.004, de 2022, manda usar a taxa do contrato nas operações prefixadas de pessoas físicas, microempresas e empresas de pequeno porte."),
    note("Use a taxa de juros do contrato, e não o Custo Efetivo Total (CET). O valor do banco pode diferir por causa dos dias até o próximo vencimento, de seguros e de impostos. Peça o valor atualizado antes de pagar."),
    note("Não vale para contratos corrigidos pela TR, pela Selic ou pela inflação, como a maioria dos imobiliários, nem para parcelas em atraso ou compras parceladas sem juros."),
    el("div", { class: "actions" }, el("a", { href: official, target: "_blank", rel: "noopener" }, "Calculadora do Cidadão")));
  panel.className = "technical-details";
  main.append(download("Baixar simulação · CSV", exported, "antecipar-parcelas.csv", undefined, key => headers[key]), panel);
}
