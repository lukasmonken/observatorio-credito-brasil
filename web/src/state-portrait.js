import { position, stateRows } from "./compare-states.js";
import { placeHistory } from "./credit-states.js";
import { accountingChange } from "./credit-context.js";
import { finite } from "./model.js";

// Cidades acompanhadas pelo FipeZAP em cada estado.
export const cityStates = {
  SP: ["São Paulo", "Barueri", "Campinas", "Diadema", "Guarujá", "Guarulhos", "Osasco", "Praia Grande", "Ribeirão Preto", "Santo André", "Santos",
    "São Bernardo do Campo", "São Caetano do Sul", "São José do Rio Preto", "São José dos Campos", "São Vicente"],
  RJ: ["Rio de Janeiro", "Niterói"], MG: ["Belo Horizonte", "Betim", "Contagem"], ES: ["Vitória", "Vila Velha"],
  PR: ["Curitiba", "Londrina", "São José dos Pinhais"],
  SC: ["Florianópolis", "Balneário Camboriú", "Blumenau", "Itajaí", "Itapema", "Joinville", "São José"],
  RS: ["Porto Alegre", "Canoas", "Caxias do Sul", "Novo Hamburgo", "Pelotas", "Santa Maria", "São Leopoldo"],
  DF: ["Brasília"], MS: ["Campo Grande"], MT: ["Cuiabá"], GO: ["Goiânia"], SE: ["Aracaju"], CE: ["Fortaleza"], PB: ["João Pessoa"],
  AL: ["Maceió"], RN: ["Natal"], PE: ["Recife", "Jaboatão dos Guararapes"], MA: ["São Luís"], BA: ["Salvador"], PI: ["Teresina"],
  PA: ["Belém"], AM: ["Manaus"],
};
const quarterMonth = q => q.slice(0, 4) + "-" + String(3 * Number(q.slice(-1))).padStart(2, "0") + "-01";
const quarterName = q => q.slice(-1) + "º trimestre de " + q.slice(0, 4);
const yearBefore = q => Number(q.slice(0, 4)) - 1 + q.slice(4);
const minus = (a, b, digits) => finite(a) && finite(b) ? Number((a - b).toFixed(digits)) : null;

// Trimestre mais recente presente em todas as fontes trimestrais e no crédito.
export function latestQuarter({ credit, income, informality, labor }) {
  const rates = labor.find(r => r.level === "N1")?.rates ?? {};
  return income.dates.findLast(q => informality.quarters.includes(q) && credit.dates.includes(quarterMonth(q)) && finite(rates[q.replace("-", "0")]));
}

// Valores dos 27 estados e do Brasil, com a mudança em um ano.
export function portraitRows({ credit, income, informality, labor }, quarter) {
  const base = stateRows(credit, labor, quarter.replace("-", "0"));
  const wages = new Map(income.places.map(p => [p.name, income.series[p.code]]));
  const people = new Map(informality.series.places.filter(p => p.level !== "N2").map(p => [p.name, p]));
  const [w, b] = [quarter, yearBefore(quarter)].map(q => income.dates.indexOf(q));
  const [i, j] = [quarter, yearBefore(quarter)].map(q => informality.quarters.indexOf(q));
  const month = credit.dates.indexOf(quarterMonth(quarter));
  const extend = row => {
    const pay = wages.get(row.name), work = people.get(row.name), firms = placeHistory(credit, row.id, "PJ")[month];
    return { ...row, income: pay[w], income_change: finite(pay[b]) ? 100 * (pay[w] / pay[b] - 1) : null,
      informality: work.informality[i], informality_change: minus(work.informality[i], work.informality[j], 1),
      underuse: work.underuse[i], underuse_change: minus(work.underuse[i], work.underuse[j], 1), default_pj_change: firms.change };
  };
  return { brazil: extend(base.brazil), states: base.states.map(extend) };
}

export function renderStatePortrait({ main, data, el, note, select, state, metric, table, details,
  number, month, download, message, charts, colors, collectionDate }) {
  const credit = data.portrait_credit, { informality, housing, state_income: income } = data;
  const sources = { credit, income, informality, labor: data.regional_labor || [] }, quarter = latestQuarter(sources);
  if (!quarter) return void main.append(message("Não há trimestre com todas as fontes nesta publicação."));
  const { brazil, states } = portraitRows(sources, quarter);
  main.append(el("div", { class: "filters" }, select("portrait-state", "Estado",
    states.map(s => [s.id, s.name]).sort((a, b) => a[1].localeCompare(b[1], "pt-BR")), "SP")));
  const me = states.find(s => s.id === state["portrait-state"]), reference = quarterMonth(quarter);
  const one = v => number(v, 1), money = v => "R$ " + number(v, 0), percent = v => one(v) + "%";
  const signed = (v, unit) => !finite(v) ? "—" : (v > 0 ? "+" : v < 0 ? "−" : "") + one(Math.abs(v)) + unit;
  const measures = [
    ["income", "Renda média do trabalho", money, "%"], ["unemployment", "Desocupação", percent, " p.p."],
    ["informality", "Informalidade", percent, " p.p."], ["underuse", "Subutilização", percent, " p.p."],
    ["default_pf", "Inadimplência das famílias", percent, " p.p."], ["default_pj", "Inadimplência das empresas", percent, " p.p."],
    ["balance", "Saldo de crédito", v => "R$ " + one(v) + " bi", "%", "growth"],
  ];
  const card = key => {
    const [, label, format] = measures.find(m => m[0] === key);
    return metric(label, finite(me[key]) ? format(me[key]) : "—", "Brasil: " + format(brazil[key]) + " · " + position(states, key, me[key]) + "º entre os estados");
  };
  const show = (row, key, format) => finite(row[key]) ? format(row[key]) : "—";
  main.append(el("h3", {}, me.name + " · " + quarterName(quarter)),
    el("div", { class: "kpis" }, ...["income", "unemployment", "informality", "default_pf"].map(card)),
    el("div", { class: "compare-table" }, table(measures.map(([key, label, format, unit, change = key + "_change"]) => ({ label,
      state: show(me, key, format), brazil: show(brazil, key, format), change: signed(me[change], unit), place: position(states, key, me[key]) + "º" })),
    [["label", "Medida"], ["state", me.name], ["brazil", "Brasil"], ["change", "Em um ano"], ["place", "Posição"]])),
    note("A posição vai do maior para o menor valor entre os 27 estados. O 1º lugar não significa melhor nem pior. A renda é a média de quem trabalha, antes dos descontos, em reais do " + quarterName(income.dates.at(-1)) + ". A variação já desconta a inflação. O crédito é o de " + month(reference) + "."));

  const periods = informality.quarters;
  const options = {
    income: ["Renda média do trabalho", "R$", "IBGE, tabela 6472", () => income.dates.map((q, i) => [q, income.series[income.places.find(p => p.name === me.name).code][i], income.series[1][i]])],
    ...Object.fromEntries([["informality", "Informalidade", 8529], ["underuse", "Subutilização", 4099]].map(([key, name, code]) => [key, [name, "%", "IBGE, tabela " + code,
      () => { const find = label => informality.series.places.find(p => p.level !== "N2" && p.name === label)[key]; return periods.map((q, i) => [q, find(me.name)[i], find("Brasil")[i]]); }]])),
    default_pf: ["Inadimplência das famílias", "%", "Banco Central, crédito por estado", () => {
      const [a, b] = [me.id, "BR"].map(id => placeHistory(credit, id, "PF")); return a.map((r, i) => [r.date, r.default, b[i].default]); }],
  };
  main.append(el("div", { class: "filters" }, select("portrait-metric", "Histórico", Object.entries(options).map(([key, [name]]) => [key, name]), "income")));
  const key = state["portrait-metric"], [name, unit, source, read] = options[key], quarterly = key !== "default_pf";
  const rows = read().map(([when, own, country]) => ({ date: quarterly ? quarterMonth(when) : when, reference_period: quarterly ? quarterName(when) : month(when), own, country }));
  const title = name + " · " + me.name + " e Brasil", period = rows[0].reference_period + " a " + rows.at(-1).reference_period;
  const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
  const format = v => finite(v) ? number(v, unit === "R$" ? 0 : key === "default_pf" ? 2 : 1) : "—", marker = quarterly ? undefined : accountingChange;
  main.append(el("section", { class: "chart-wrap" }, el("h3", {}, title), plot, note(source + " · " + period + " · " + (unit === "R$" ? "R$ do " + quarterName(income.dates.at(-1)) : unit)),
    marker ? el("a", { class: "methodology-break", href: marker.source, target: "_blank", rel: "noopener" }, marker.label + " · A comparação da inadimplência entre períodos requer cautela.") : null,
    details("Ver histórico em tabela", table([...rows].reverse(), [["reference_period", "Período"], ["own", me.name + " (" + unit + ")", format], ["country", "Brasil (" + unit + ")", format]]))));
  charts().then(c => c.drawLines(plot, [[me.name, "own"], ["Brasil", "country"]].map(([label, field], i) => ({ name: label, color: colors[i], unit, metric: field, rows, methodologyBreak: !!marker })), [unit], {
    title, source, period, asOf: collectionDate((quarterly ? key === "income" ? income : informality : credit).collected_at), methodologyBreak: marker,
  })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico em tabela.", "error"));
  });

  const last = list => list?.findLast(r => finite(r[1])), cost = last(housing.costs[me.name]), national = last(housing.costs.Brasil);
  const cities = (cityStates[me.id] || []).filter(c => last(housing.prices.sale[c])).map(city => {
    const sale = last(housing.prices.sale[city]), rent = last(housing.prices.rent[city]);
    return { city, date: sale[0], sale: sale[1], annual: sale[3], rent: rent?.[1] ?? null };
  }).sort((a, b) => b.sale - a.sale);
  main.append(el("h3", {}, "Imóveis e construção"),
    note("Construir custa em média " + money(cost[1]) + " por m² em " + month(cost[0]) + ". No Brasil, " + money(national[1]) + ". O valor não inclui o terreno nem o lucro da construtora."),
    ...(cities.length ? [el("div", { class: "jobs-table" }, table(cities, [["city", "Cidade"], ["sale", "Venda (R$/m²)", v => number(v, 0)], ["annual", "Venda em 12 meses (%)", one],
      ["rent", "Aluguel (R$/m²)", v => finite(v) ? number(v) : "—"]])), note("Preços de anúncios de apartamentos em " + month(cities[0].date) + " · FipeZAP.")]
      : [note("O FipeZAP não acompanha cidades deste estado.")]));

  const headers = { quarter: "Trimestre", id: "Sigla", place: "Localidade", income: "Renda média do trabalho (R$)", income_change: "Renda em um ano, já descontada a inflação (%)", unemployment: "Desocupação (%)",
    unemployment_change: "Desocupação em um ano (p.p.)", informality: "Informalidade (%)", informality_change: "Informalidade em um ano (p.p.)", underuse: "Subutilização (%)", underuse_change: "Subutilização em um ano (p.p.)",
    default_pf: "Inadimplência das famílias (%)", default_pf_change: "Inadimplência das famílias em um ano (p.p.)", default_pj: "Inadimplência das empresas (%)", default_pj_change: "Inadimplência das empresas em um ano (p.p.)",
    balance: "Saldo de crédito (R$ bi)", growth: "Saldo em um ano (%)", source: "Fonte" };
  const exported = [me, brazil, ...states.filter(s => s !== me)].map(row => Object.fromEntries(Object.keys(headers).map(k => [k,
    k === "quarter" ? quarterName(quarter) : k === "place" ? row.name : k === "source" ? "IBGE, PNAD Contínua; Banco Central, crédito por estado" : row[k]])));
  const panel = details("Detalhes técnicos",
    note("Renda: rendimento médio mensal habitual em todos os trabalhos, de quem tem 14 anos ou mais e recebe pelo trabalho. O IBGE atualiza toda a série para os preços do último trimestre. Aposentadorias, pensões e benefícios ficam fora."),
    note("Desocupação, informalidade, subutilização e renda são estimativas por amostra. Diferenças pequenas entre estados podem não ser reais."),
    note("Inadimplência: parte da dívida com atraso acima de 90 dias. O saldo está em reais da época e não considera o tamanho da população."),
    note("O retrato usa o trimestre mais recente com todas as fontes. Imóveis e construção usam o último mês disponível."),
    el("div", { class: "actions" }, ...[["IBGE · Renda, tabela 6472", "https://sidra.ibge.gov.br/tabela/6472"], ["IBGE · Desocupação, tabela 4099", "https://sidra.ibge.gov.br/tabela/4099"], ["IBGE · Informalidade, tabela 8529", "https://sidra.ibge.gov.br/tabela/8529"]]
      .map(([text, href]) => el("a", { href, target: "_blank", rel: "noopener" }, text))));
  panel.className = "technical-details";
  main.append(el("div", { class: "actions" }, el("a", { class: "text-link", href: "#comparison?v=1&comparison-view=states&compare-a=" + me.id + "&compare-b=" + (me.id === "SP" ? "RJ" : "SP") }, "Comparar com outro estado")),
    download("Baixar os 27 estados · CSV", exported, "retrato-" + me.id.toLowerCase() + "-" + quarter.replace("-", "-T") + ".csv", undefined, k => headers[k]), panel);
}
