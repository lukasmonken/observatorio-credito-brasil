import { monthlyRates, parseMoney } from "./calculator.js";
import { lawsChecked, rulesFor } from "./work-tables.js";

export const maxValue = 50000;
const types = [["mei", "MEI"], ["three", "Simples · a partir de 6%"], ["five", "Simples · a partir de 15,5%"]];
const exampleAccountant = 200;
// Com 28% da receita em pró-labore, a empresa de serviços paga pelo Anexo III.
const factorR = 0.28;

// Contribuição do empregado, faixa a faixa, até o teto.
export function employeeInss(salary, rules) {
  let floor = 0, total = 0;
  for (const [limit, rate] of rules.inss) {
    total += Math.max(0, Math.min(salary, limit) - floor) * rate / 100;
    floor = limit;
  }
  return total;
}

// Imposto retido no mês, com a dedução mais favorável entre INSS e desconto simplificado.
export function incomeTax(gross, inss, rules) {
  const base = Math.max(0, gross - Math.max(inss, rules.simplified));
  const [, rate, deduct] = rules.income.find(([limit]) => base <= limit);
  const tax = Math.max(0, base * rate / 100 - deduct), { full, amount, end, base: start, slope } = rules.relief;
  const relief = gross <= full ? amount : gross <= end ? start - slope * gross : 0;
  return Math.max(0, tax - relief);
}

// Média mensal de um ano: 11 salários, um mês de férias com adicional de um terço e o 13º.
export function employee(salary, benefits, rules) {
  const pays = [...Array(11).fill(salary), salary * 4 / 3, salary];
  const inss = pays.map(p => employeeInss(p, rules)), month = value => value / 12;
  const parts = {
    base: salary, extras: month(salary * 4 / 3), fgts: month(pays.reduce((a, b) => a + b, 0) * 0.08), benefits,
    inss: -month(inss.reduce((a, b) => a + b, 0)),
    income: -month(pays.reduce((sum, p, i) => sum + incomeTax(p, inss[i], rules), 0)),
  };
  return { ...parts, total: Object.values(parts).reduce((a, b) => a + b, 0), pocket: salary - inss[0] - incomeTax(salary, inss[0], rules) };
}

// Média mensal de um ano como empresa. Os dias de descanso não são pagos.
export function contractor(value, type, daysOff, costs, rules) {
  const revenue = value * (12 - daysOff / 30), parts = { base: value, rest: revenue / 12 - value, costs: -costs };
  if (type === "mei") {
    parts.company = -(rules.minimum * rules.mei.rate / 100 + rules.mei.services);
    parts.inss = parts.income = 0;
  } else {
    const [, rate, deduct] = rules.simples[type].find(([limit]) => revenue <= limit);
    parts.company = -(revenue * rate / 100 - deduct) / 12;
    // Retirada mensal do sócio, que paga INSS de 11% e imposto de renda. O resto sai como lucro.
    const salary = Math.max(rules.minimum, type === "three" ? revenue / 12 * factorR : 0);
    const inss = Math.min(salary, rules.inss.at(-1)[0]) * 0.11;
    parts.inss = -inss;
    parts.income = -incomeTax(salary, inss, rules);
  }
  return { ...parts, revenue, total: Object.values(parts).reduce((a, b) => a + b, 0), allowed: type !== "mei" || revenue <= rules.mei.limit };
}

// Menor valor mensal de PJ que deixa o mesmo que o CLT. Nulo quando não cabe no tipo de empresa.
export function matchingValue(target, type, daysOff, costs, rules) {
  let low = 0, high = maxValue;
  if (contractor(high, type, daysOff, costs, rules).total < target) return null;
  for (let step = 0; step < 50; step++) {
    const middle = (low + high) / 2;
    if (contractor(middle, type, daysOff, costs, rules).total < target) low = middle; else high = middle;
  }
  return contractor(high, type, daysOff, costs, rules).allowed ? high : null;
}

// Direitos na demissão sem justa causa, além do FGTS já contado mês a mês.
export function dismissal(salary, years, rules) {
  const deposits = salary * (13 + 1 / 3) * 0.08 * years, days = Math.min(90, 30 + 3 * years);
  const { first, second, cap } = rules.unemployment;
  const raw = salary <= first ? salary * 0.8 : salary <= second ? first * 0.8 + (salary - first) * 0.5 : cap;
  const instalment = Math.min(cap, Math.max(rules.minimum, raw)), count = years >= 2 ? 5 : 4;
  const parts = { fine: deposits * 0.4, notice: salary * days / 30, unemployment: instalment * count };
  return { ...parts, deposits, days, count, instalment, total: parts.fine + parts.notice + parts.unemployment };
}

export function renderWork({ main, data, series, el, note, select, textInput, state, metric, table, details, number, download, message }) {
  const { dates, series: wage, code } = data.minimum_wage;
  const rules = rulesFor(Number(new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 4)),
    monthlyRates(188, series.get(188) || []), dates.map((date, i) => [date, wage[code][i]]));
  const typed = (key, label, initial) => {
    const field = textInput(key, label, initial);
    Object.assign(field.querySelector("input"), { inputMode: "decimal", autocomplete: "off", maxLength: 20 });
    return field;
  };
  main.append(el("div", { class: "filters" }, typed("work-salary", "Salário CLT, antes dos descontos (R$)", "3.000,00"),
    typed("work-benefits", "Benefícios do CLT por mês (R$, opcional)", ""), typed("work-value", "Valor mensal como PJ (R$)", "4.000,00")),
  el("div", { class: "filters" }, select("work-type", "Tipo de empresa", types, "mei"),
    select("work-days", "Descanso por ano sem receber", [[0, "Nenhum"], [15, "15 dias"], [30, "30 dias"], [45, "45 dias"]], 30),
    typed("work-costs", "Contador e outros gastos do PJ (R$ por mês, opcional)", ""),
    select("work-tenure", "Demissão depois de", [1, 2, 3, 5, 10].map(y => [y, y + (y === 1 ? " ano" : " anos")]), 2)),
  note("Em benefícios, some o que a empresa paga: vale-refeição, plano de saúde e outros."));

  const type = state["work-type"], daysOff = Number(state["work-days"]), years = Number(state["work-tenure"]);
  const optional = (key, blank) => !state[key].trim() ? blank : /^0+([.,]0*)?$/.test(state[key].trim()) ? 0 : parseMoney(state[key]);
  const salary = parseMoney(state["work-salary"]), value = parseMoney(state["work-value"]);
  const benefits = optional("work-benefits", 0), costs = optional("work-costs", type === "mei" ? 0 : exampleAccountant);
  if ([salary, value, benefits, costs].includes(null)) return void main.append(message("Informe valores em reais. Exemplo: 3.000,00.", "alert"));
  if (salary > maxValue || value > maxValue) return void main.append(message("A conta vale para valores de até R$ 50.000,00 por mês.", "alert"));

  const money = v => "R$ " + number(v, 0), cents = v => "R$ " + number(v);
  const clt = employee(salary, benefits, rules), pj = contractor(value, type, daysOff, costs, rules);
  const even = matchingValue(clt.total, type, daysOff, costs, rules), gap = (Math.round(pj.total * 100) - Math.round(clt.total * 100)) / 100, out = dismissal(salary, years, rules);
  const warnings = [];
  if (rules.pending.length) warnings.push("A conta ainda usa valores do ano anterior de " + rules.pending.join(", ").replace(/, ([^,]*)$/, " e $1") + ". Eles mudam sozinhos quando saírem os dados de " + rules.year + ".");
  if (rules.lawsOld) warnings.push("As regras de imposto de renda, Simples e MEI foram conferidas até " + lawsChecked + ". Uma lei mais nova pode ter mudado o resultado.");
  if (salary < rules.minimum) warnings.push("O salário informado é menor que o mínimo de " + cents(rules.minimum) + ". Com carteira e jornada completa, isso não é permitido.");
  if (!pj.allowed) warnings.push("Esse valor soma " + money(pj.revenue) + " por ano e passa do limite do MEI, de " + money(rules.mei.limit) + ". Escolha o Simples.");
  main.append(...warnings.map(text => message(text)), el("h3", {}, "Quanto sobra, em média, por mês"),
    el("div", { class: "kpis" }, metric("CLT", cents(clt.total), "Em um mês comum, caem " + cents(clt.pocket) + " na conta"),
      metric("PJ", cents(pj.total), "Depois de impostos, gastos e descanso"),
      metric("PJ que empata com o CLT", even === null ? "—" : cents(even), even === null ? "Não cabe neste tipo de empresa" : "Valor mensal para chegar ao mesmo resultado")),
    note(Math.abs(gap) < 0.005 ? "Os dois deixam o mesmo valor." : "O " + (gap > 0 ? "PJ" : "CLT") + " deixa " + cents(Math.abs(gap)) + " a mais por mês, em média. O PJ combinado é " + number(Math.abs(100 * (value / salary - 1)), 0) + "% " + (value >= salary ? "maior" : "menor") + " que o salário."));
  const lines = [["Valor combinado", "base"], ["13º e adicional de férias", "extras"], ["FGTS", "fgts"], ["Benefícios", "benefits"],
    ["INSS descontado", "inss"], ["Imposto de renda", "income"], [type === "mei" ? "Guia mensal do MEI, com INSS" : "Guia do Simples", "company"], ["Contador e outros gastos", "costs"],
    ["Descanso sem receber", "rest"], ["Sobra por mês, em média", "total"]].map(([name, key]) => ({ name, clt: clt[key] ?? 0, pj: pj[key] ?? 0 }));
  const shown = lines.filter((r, i) => i === 0 || r.clt || r.pj), cell = v => v ? number(v).replace("-", "−") : "—";
  main.append(el("div", { class: "jobs-table" }, table(shown, [["name", "Por mês"], ["clt", "CLT (R$)", cell], ["pj", "PJ (R$)", cell]])),
    note("O FGTS é seu, mas só pode ser sacado em casos como demissão sem justa causa e compra da casa própria."));

  main.append(el("h3", {}, "Se a demissão vier depois de " + years + (years === 1 ? " ano" : " anos")),
    note("Sem justa causa, o CLT ainda recebe cerca de " + money(out.total) + ", além do FGTS guardado, de " + money(out.deposits) + ". O PJ só recebe o que estiver no contrato. Para juntar o mesmo valor, precisaria guardar " + cents(out.total / (12 * years)) + " por mês."),
    el("div", { class: "jobs-table" }, table([
      { name: "Multa de 40% do FGTS", value: out.fine }, { name: "Aviso prévio de " + out.days + " dias", value: out.notice },
      { name: "Seguro-desemprego: até " + out.count + " parcelas de " + cents(out.instalment), value: out.unemployment }],
    [["name", "Direito"], ["value", "Valor (R$)", v => number(v)]])));

  main.append(el("h3", {}, "O que a conta não mostra"),
    note("No CLT: afastamento por doença, licença-maternidade ou paternidade e aposentadoria calculada sobre o salário, até o teto do INSS."),
    note("No PJ: liberdade de horário, chance de ter mais clientes e preço negociável. " + (type === "mei" ? "O MEI também tem auxílio-doença, licença-maternidade e aposentadoria pelo INSS, em geral de um salário mínimo." : "A aposentadoria e os auxílios do INSS seguem a retirada mensal, não o valor do contrato.")),
    note("Se o trabalho tem chefe, horário fixo e rotina de empregado, a Justiça pode reconhecer vínculo de emprego. Isto é uma simulação, não uma orientação jurídica ou contábil."));

  const panel = details("Detalhes técnicos",
    note("Regras de " + rules.year + ". Salário mínimo de " + cents(rules.minimum) + ", limite do MEI de " + money(rules.mei.limit) + " por ano e teto do INSS de " + cents(rules.inss.at(-1)[0]) + "."),
    note("O salário mínimo vem do Banco Central. Em janeiro, as faixas do INSS e do seguro-desemprego sobem pelo INPC do ano anterior, o mesmo índice das portarias oficiais. " + (rules.estimated ? "As de " + rules.year + " foram calculadas assim." : "As de " + rules.year + " são as oficiais.") + " Imposto de renda, Simples e MEI só mudam por lei."),
    note("CLT: um ano com 11 salários, um mês de férias com adicional de um terço e o 13º, dividido por 12. INSS por faixa e FGTS de 8%. O imposto de renda é o retido em cada pagamento, com a redução para quem recebe até R$ 7.350,00, sem dependentes e sem o ajuste da declaração anual."),
    note("MEI: 5% do salário mínimo mais R$ 5,00 de imposto sobre serviços. Só vale para as atividades permitidas. Profissões como medicina, engenharia, advocacia e programação não podem ser MEI."),
    note("Simples a partir de 6% (Anexo III): retirada de 28% da receita, ou um salário mínimo se for maior. Simples a partir de 15,5% (Anexo V): retirada de um salário mínimo. A retirada paga 11% de INSS e imposto de renda, e o resto sai como lucro. Confirme o seu caso com um contador."),
    note("Sem um valor informado, o Simples usa " + cents(exampleAccountant) + " por mês de contador, como exemplo."),
    note("Demissão: aviso de 30 dias mais 3 por ano, até 90. Seguro-desemprego no primeiro pedido, enquanto a pessoa não consegue outro trabalho. Férias e 13º proporcionais já estão na média mensal. O FGTS aparece sem rendimento."),
    el("div", { class: "actions" }, el("a", { href: "https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas", target: "_blank", rel: "noopener" }, "Tabelas do imposto de renda"),
      el("a", { href: "https://www.gov.br/inss/pt-br/direitos-e-deveres/inscricao-e-contribuicao/tabela-de-contribuicao-mensal", target: "_blank", rel: "noopener" }, "Tabela do INSS")));
  panel.className = "technical-details";
  const headers = { name: "Item", clt: "CLT (R$ por mês)", pj: "PJ (R$ por mês)", rules: "Regras do ano" };
  main.append(download("Baixar simulação · CSV", lines.map(r => ({ ...r, rules: rules.year })), "clt-ou-pj.csv", undefined, key => headers[key]), panel);
}
