import { monthlyRates } from "./calculator.js";
import { finite } from "./model.js";
import { amount, toolKit } from "./tool-kit.js";

// Os nove grupos do IPCA, com gastos de exemplo. A descrição segue a classificação do IBGE.
export const groups = [
  ["food", 1635, "Alimentação", "1.000,00", "mercado, feira, restaurante e lanche"],
  ["housing", 1636, "Moradia", "900,00", "aluguel, condomínio, luz, água, gás, reparos e limpeza"],
  ["goods", 1637, "Artigos de casa", "100,00", "móveis, eletrodomésticos, roupa de cama e consertos"],
  ["clothes", 1638, "Roupas e calçados", "150,00", "roupas, calçados e acessórios"],
  ["transport", 1639, "Transporte", "600,00", "ônibus, combustível, carro e viagem"],
  ["health", 1641, "Saúde e higiene", "400,00", "plano, remédios, consultas e higiene pessoal"],
  ["personal", 1642, "Lazer e serviços", "300,00", "cabeleireiro, passeios, hotel, animais e serviço doméstico"],
  ["school", 1643, "Educação", "200,00", "escola, faculdade, cursos, livros e academia"],
  ["phone", 1640, "Comunicação", "150,00", "celular, internet e streaming"],
];
const windows = [[12, "12 meses"], [24, "2 anos"], [36, "3 anos"], [60, "5 anos"]];

// Quanto a compra de hoje custava antes. A inflação da pessoa é a variação desse total.
export function basketInflation(spending, rates) {
  const total = spending.reduce((a, b) => a + b, 0), factors = rates.map(list => list.reduce((f, r) => f * (1 + r / 100), 1));
  const past = spending.map((v, i) => v / factors[i]), before = past.reduce((a, b) => a + b, 0);
  const running = rates.map(() => 1), path = rates[0].map((_, t) => {
    rates.forEach((list, i) => { running[i] *= 1 + list[t] / 100; });
    return 100 * (past.reduce((sum, v, i) => sum + v * running[i], 0) / before - 1);
  });
  return { total, before, rate: 100 * (total / before - 1), path, parts: spending.map((v, i) => ({ value: v, share: 100 * v / total, rate: 100 * (factors[i] - 1), more: v - past[i] })) };
}

export function renderMyInflation(ui) {
  const { main, data, el, note, select, state, metric, table, details, number, month, series } = ui;
  const { typed, money, stop, plot, finish, links } = toolKit(ui);
  main.append(note("Digite quanto gasta por mês em cada grupo. Os valores iniciais são só um exemplo. Deixe em branco o que não gasta."),
    el("div", { class: "filters spending" }, groups.map(([key, , label, example]) => typed("basket-" + key, label + " (R$)", example)), select("basket-window", "Comparar com", windows.map(([n, label]) => [n, label + " atrás"]), 12)),
    details("O que entra em cada grupo", table(groups.map(([, , name, , text]) => ({ name, text })), [["name", "Grupo"], ["text", "Exemplos"]])));
  const spending = groups.map(([key]) => amount(state["basket-" + key]));
  if (spending.includes(null)) return stop("Informe os gastos em reais. Exemplo: 1.000,00.");
  if (!spending.some(Boolean)) return stop("Informe o gasto em pelo menos um grupo.");

  const size = Number(state["basket-window"]), ipca = new Map(monthlyRates(433, series.get(433) || []).map(r => [r.date, r.rate]));
  const maps = groups.map(([, code]) => new Map((series.get(code) || []).filter(r => finite(r.original)).map(r => [r.date, r.original])));
  const dates = [...ipca.keys()].filter(d => maps.every(m => m.has(d))).slice(-size);
  if (dates.length < size) return stop("Não há dados de todos os grupos para este período.");
  const result = basketInflation(spending, maps.map(m => dates.map(d => m.get(d))));
  let factor = 1;
  const rows = dates.map((date, i) => { factor *= 1 + ipca.get(date) / 100; return { date, mine: result.path[i], ipca: 100 * (factor - 1) }; });
  const official = rows.at(-1).ipca, gap = Number(result.rate.toFixed(2)) - Number(official.toFixed(2)), range = month(dates[0]) + " a " + month(dates.at(-1)), same = Math.abs(gap) < 0.005;
  const parts = result.parts.map((p, i) => ({ name: groups[i][2], ...p })).filter(p => p.value).sort((a, b) => b.more - a.more);
  main.append(el("h3", {}, same ? "Sua inflação foi igual à oficial" : "Sua inflação foi " + (gap > 0 ? "maior" : "menor") + " que a oficial"),
    el("div", { class: "kpis" }, metric("Minha inflação", number(result.rate) + "%", range), metric("Inflação oficial (IPCA)", number(official) + "%", same ? "Igual" : number(Math.abs(gap)) + " ponto " + (gap > 0 ? "abaixo" : "acima") + " da sua"),
      metric("As mesmas compras custavam", money(result.before), "Hoje custam " + money(result.total) + " por mês")),
    el("div", { class: "jobs-table" }, table(parts, [["name", "Grupo"], ["share", "Peso (%)", v => number(v, 1)], ["rate", "Inflação (%)", number], ["more", "Efeito (R$)", number]])),
    note("O peso é a parte de cada grupo nos seus gastos. O efeito mostra quanto a alta ou a queda dos preços mudou o seu gasto mensal com cada grupo."));
  plot({ title: "Minha inflação e a oficial", period: range, caption: "IBGE, distribuição pelo Banco Central · Acumulado no período · %", unit: "%", lines: [["Minha inflação", "mine"], ["IPCA", "ipca"]], rows,
    source: "IBGE, distribuição pelo Banco Central", asOf: data.manifest.as_of,
    more: details("Ver mês a mês", table([...rows].reverse(), [["date", "Mês", month], ["mine", "Minha inflação (%)", number], ["ipca", "IPCA (%)", number]])) });

  finish("minha-inflacao", { group: "Grupo", sgs_code: "Código SGS", spending_brl: "Gasto por mês (R$)", share_pct: "Peso (%)", inflation_pct: "Inflação (%)", effect_brl: "Efeito por mês (R$)", start: "Início", end: "Fim" },
    result.parts.map((p, i) => ({ group: groups[i][2], sgs_code: groups[i][1], spending_brl: p.value, share_pct: p.share, inflation_pct: p.rate, effect_brl: p.more, start: dates[0], end: dates.at(-1) })),
    "A conta calcula quanto as compras de hoje custavam no início do período, pela inflação de cada grupo, e compara com o gasto atual.",
    "Usa a média nacional de cada grupo do IPCA. Dentro do grupo, os seus preços podem ter mudado mais ou menos. Quem gasta com plano de saúde, por exemplo, pode ter alta diferente da média de Saúde.",
    "O IPCA usa os pesos médios das famílias com renda de 1 a 40 salários mínimos. Parcelas de dívidas, impostos e investimentos não entram na inflação. Não some esses gastos.",
    links(["IPCA no IBGE", "https://www.ibge.gov.br/estatisticas/economicas/precos-e-custos/9256-indice-nacional-de-precos-ao-consumidor-amplo.html"]));
}
