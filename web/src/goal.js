import { monthlyRates, parseMoney } from "./calculator.js";
import { cdiShare, taxRate } from "./savings.js";

const official = "https://www3.bcb.gov.br/CALCIDADAO/publico/exibirFormAplicacaoDepositosRegulares.do?method=exibirFormAplicacaoDepositosRegulares";
const terms = [6, 12, 18, 24, 36, 48, 60, 84, 120, 180, 240];
const shares = [80, 90, 95, 100, 105, 110, 115, 120];

// Taxa mensal que, repetida, dá o mesmo resultado das taxas informadas.
export const average = rates => 100 * (rates.reduce((f, r) => f * (1 + r / 100), 1) ** (1 / rates.length) - 1);

// Quanto vale cada real depois de n meses, já sem o imposto do CDB quando houver.
export function growth(rate, months, taxed) {
  const gross = (1 + rate / 100) ** months;
  return taxed ? gross - (gross - 1) * taxRate(Math.round(months * 365 / 12)) / 100 : gross;
}

// Depósitos iguais no início de cada mês, o primeiro hoje. O resgate é um mês depois do último.
export function savingPlan(goal, initial, months, rate, taxed = false) {
  const factors = Array.from({ length: months }, (_, i) => growth(rate, i + 1, taxed));
  const deposit = Math.max(0, (goal - initial * factors.at(-1)) / factors.reduce((a, b) => a + b));
  let sum = 0;
  const rows = [{ n: 0, saved: initial, value: initial }, ...factors.map((f, i) => {
    sum += f;
    return { n: i + 1, saved: initial + deposit * (i + 1), value: initial * f + deposit * sum };
  })];
  return { deposit, rows, saved: rows.at(-1).saved, value: rows.at(-1).value };
}

export function renderGoal({ main, data, el, note, select, textInput, state, metric, table, details,
  number, month, download, message, charts, colors, series, collectionDate }) {
  const { dates, codes, series: values, collected_at } = data.goal_rates;
  const typed = (key, label, initial) => {
    const field = textInput(key, label, initial);
    Object.assign(field.querySelector("input"), { inputMode: "decimal", autocomplete: "off", maxLength: 20 });
    return field;
  };
  main.append(el("div", { class: "filters" }, typed("goal-value", "Quanto quer juntar (R$)", "10.000,00"),
    select("goal-months", "Em quanto tempo", terms.map(n => [n, n < 24 ? n + " meses" : n / 12 + " anos"]), 24),
    typed("goal-initial", "Já tem guardado (R$, opcional)", ""),
    select("goal-share", "CDB paga", shares.map(s => [s, s + "% do CDI"]), 100),
    select("goal-prices", "Meta", [["fixed", "Valor informado"], ["ipca", "Corrigida pela inflação"]], "fixed")));
  const target = parseMoney(state["goal-value"]), typedInitial = state["goal-initial"].trim();
  const initial = /^0*([.,]0*)?$/.test(typedInitial) ? 0 : parseMoney(typedInitial);
  if (target === null || initial === null) {
    main.append(message("Informe valores em reais. Exemplo: 10.000,00.", "alert"));
    return;
  }

  const months = Number(state["goal-months"]), share = Number(state["goal-share"]);
  const inflation = average(monthlyRates(433, series.get(433) || []).slice(-12).map(r => r.rate));
  const corrected = state["goal-prices"] === "ipca", goal = corrected ? target * (1 + inflation / 100) ** months : target;
  const cdi = average(values[codes.cdi].slice(-12).map(r => cdiShare(r, share))), savings = average(values[codes.savings_new].slice(-12));
  const cdb = "CDB a " + share + "% do CDI";
  const plans = [[cdb + ", após imposto", cdi, true], ["Poupança", savings, false], ["Sem render nada", 0, false]]
    .map(([name, rate, taxed]) => ({ name, rate, ...savingPlan(goal, initial, months, rate, taxed) }))
    .map(p => ({ ...p, earned: p.value - p.saved }));
  const money = v => "R$ " + number(v), length = months < 24 ? months + " meses" : months / 12 + " anos";
  const window = month(dates.at(-12)) + " a " + month(dates.at(-1));
  main.append(el("h3", {}, money(goal) + " em " + length),
    el("div", { class: "kpis" }, ...plans.map(p => metric(p.name, money(p.deposit), p.deposit ? "por mês" : "O que já tem basta"))),
    ...(corrected ? [note("Para comprar o que hoje custa " + money(target) + ", seriam necessários " + money(goal) + " com inflação de " + number(100 * ((1 + inflation / 100) ** 12 - 1), 1) + "% ao ano.")] : []),
    note("É uma simulação, não uma previsão. Repete, em todos os meses, o rendimento médio de " + window + ". Os juros mudam, e quanto maior o prazo, maior a chance de o resultado ser diferente."),
    el("div", { class: "jobs-table" }, table(plans, [["name", "Aplicação"], ["deposit", "Guardar por mês (R$)", number], ["saved", "Total guardado (R$)", number],
      ["earned", "Rendimento (R$)", number], ["rate", "Taxa usada (% a.m.)", number]])));

  const plan = plans[0], title = "Caminho até a meta · " + cdb, period = length;
  const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
  main.append(el("section", { class: "chart-wrap" }, el("h3", {}, title), plot,
    note("Simulação com taxas do Banco Central · " + period + " · R$. O CDB aparece após o imposto devido se o resgate fosse naquele mês."),
    details("Ver mês a mês", table(plan.rows, [["n", "Mês", v => number(v, 0)], ["saved", "Total guardado (R$)", number], ["value", "Valor no CDB (R$)", number]]))));
  charts().then(c => c.drawLines(plot, [["Valor no CDB", "value"], ["Total guardado", "saved"]].map(([name, metric], i) => ({
    name, color: colors[i], unit: "R$", metric, rows: plan.rows.slice(1).map(r => ({ ...r, date: String(r.n), reference_period: "Mês " + r.n })) })), ["R$"], {
    title, source: "Simulação com taxas do Banco Central", period, elapsedUnit: "Mês", axisTitle: "Meses", asOf: collectionDate(collected_at),
  })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("O gráfico não carregou. Consulte a tabela mês a mês.", "error"));
  });

  const headers = { option: "Aplicação", goal_brl: "Meta (R$)", months: "Meses", initial_brl: "Já guardado (R$)", rate_pct_month: "Taxa usada (% a.m.)",
    deposit_brl: "Guardar por mês (R$)", saved_brl: "Total guardado (R$)", earned_brl: "Rendimento (R$)", window: "Período das taxas", source: "Fonte" };
  const source = "Simulação com BCB/SGS " + [codes.cdi, codes.savings_new, ...(corrected ? [433] : [])].join(", ");
  const exported = plans.map(p => ({ option: p.name, goal_brl: goal, months, initial_brl: initial, rate_pct_month: p.rate,
    deposit_brl: p.deposit, saved_brl: p.saved, earned_brl: p.earned, window, source }));
  const panel = details("Detalhes técnicos",
    note("Os depósitos são iguais e no início de cada mês, o primeiro hoje. O resgate é um mês depois do último. É a mesma conta da Calculadora do Cidadão, do Banco Central, mais o imposto do CDB e o valor já guardado."),
    note("A taxa usada é a média dos últimos 12 meses com dados: " + number(savings, 4) + "% ao mês na poupança e " + number(cdi, 4) + "% no CDB, antes do imposto."),
    note("O imposto do CDB é calculado para cada depósito, conforme o tempo aplicado: 22,5% do rendimento até 180 dias, 20% de 181 a 360, 17,5% de 361 a 720 e 15% acima de 720. A poupança é isenta para pessoas físicas."),
    note("Taxas e custos da instituição e o IOF não entram na conta. O IOF só incide sobre aplicações resgatadas com menos de 30 dias."),
    note("Na meta corrigida, a inflação é o IPCA médio dos últimos 12 meses. Os depósitos continuam iguais até o fim."),
    el("div", { class: "actions" }, el("a", { href: official, target: "_blank", rel: "noopener" }, "Calculadora do Cidadão")));
  panel.className = "technical-details";
  main.append(download("Baixar simulação · CSV", exported, "quanto-guardar.csv", undefined, key => headers[key]), panel);
}
