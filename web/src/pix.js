import { position } from "./compare-states.js";
import { finite } from "./model.js";
import { averagesTable } from "./period-averages.js";
import { shareHash } from "./share.js";

export const means = { pix: "Pix", credit: "Cartão de crédito", debit: "Cartão de débito", prepaid: "Cartão pré-pago", direct: "Débito direto", boleto: "Boleto",
  transfer: "Transferência no mesmo banco", bills: "Contas e tributos por convênio", cash: "Saque em caixa eletrônico", ted: "TED", cheque: "Cheque", old: "DOC e TEC" };
const growth = (values, i) => i >= 12 && values[i - 12] ? 100 * (values[i] / values[i - 12] - 1) : null;

// Quantidade em bilhões, valor em R$ bilhões e valor médio em reais.
export function countryRows({ dates, country, fraud }) {
  return dates.map((date, i) => {
    const f = fraud.dates.indexOf(date), read = key => f < 0 ? null : fraud[key][f];
    return { date, quantity: country.quantity[i] / 1e6, value: country.value[i] / 1e3, average: 1000 * country.value[i] / country.quantity[i],
      quantity12: growth(country.quantity, i), value12: growth(country.value, i), fraud: read("rate"), accepted: read("accepted"),
      lost: f < 0 ? null : fraud.value[f] / 1e6, returned: read("returned") };
  });
}

// O Brasil soma os 27 estados, para comparar com a mesma base.
export function stateRows({ dates, places, states }, i) {
  const keys = Object.keys(states[places[0].id]);
  const build = (id, name, v) => {
    const sent = j => v.sent_people[j] + v.sent_firms[j], received = v.received[i] + v.received_firms[i];
    return { id, name, each: v.sent_people[i] / v.payers[i], average: v.value_people[i] / v.sent_people[i], quantity: sent(i) / 1e6,
      value: (v.value_people[i] + v.value_firms[i]) / 1e9, firms: 100 * v.received_firms[i] / received,
      growth: i >= 12 ? 100 * (sent(i) / sent(i - 12) - 1) : null };
  };
  const all = Object.fromEntries(keys.map(k => [k, dates.map((_, j) => places.reduce((t, p) => t + states[p.id][k][j], 0))]));
  return { brazil: build("BR", "Brasil", all), states: places.map(p => build(p.id, p.name, states[p.id])).sort((a, b) => b.each - a.each) };
}

// Participação de cada meio no número de pagamentos do trimestre.
export function meansRows({ quarters, methods }, quarter) {
  const i = quarters.indexOf(quarter), before = Math.max(0, i - 4);
  const at = (key, field, j) => key === "old" ? methods.doc[field][j] + methods.tec[field][j] : methods[key][field][j];
  const total = j => Object.keys(means).reduce((t, key) => t + at(key, "quantity", j), 0), [now, then] = [total(i), total(before)];
  return Object.entries(means).map(([key, name]) => ({ key, name, quantity: at(key, "quantity", i) / 1e6, share: 100 * at(key, "quantity", i) / now,
    before: i >= 4 ? 100 * at(key, "quantity", before) / then : null, value: at(key, "value", i) / 1e3 })).sort((a, b) => b.quantity - a.quantity);
}

export function renderPix({ main, data, el, note, select, state, metric, table, details,
  number, month, download, message, charts, colors, collectionDate }) {
  const base = data.pix, { dates, places, quarters } = base, country = countryRows(base), last = dates.length - 1;
  main.append(el("div", { class: "filters" }, select("pix-date", "Mês", [...dates].reverse().map(d => [d, month(d)]))));
  const i = dates.indexOf(state["pix-date"]), now = country[i], one = v => number(v, 1), whole = v => number(v, 0);
  const change = v => finite(v) ? (v > 0 ? "+" : v < 0 ? "−" : "") + one(Math.abs(v)) + "% em 12 meses" : "Sem 12 meses anteriores";
  const show = { metric: "value" }, source = "Banco Central, estatísticas do Pix", asOf = collectionDate(base.collected_at);
  const chart = (title, lines, unit, caption, digits, extra) => {
    const from = lines[0].rows[0].date, period = month(from) + " a " + month(lines[0].rows.at(-1).date);
    const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
    main.append(el("section", { class: "chart-wrap" }, el("h3", {}, title), plot, note(source + " · " + period + " · " + caption), ...extra,
      details("Ver histórico em tabela", table(lines[0].rows.map((r, j) => ({ date: r.date, ...Object.fromEntries(lines.map((l, k) => ["v" + k, l.rows[j].value])) })).reverse(),
        [["date", "Mês", month], ...lines.map((l, k) => ["v" + k, l.name + " (" + unit + ")", v => finite(v) ? number(v, digits) : "—"])]))));
    charts().then(c => c.drawLines(plot, lines.map((l, k) => ({ name: l.name, color: colors[k], unit, ...show, rows: l.rows })), [unit], { title, source, period, asOf }))
      .catch(() => { if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico em tabela.", "error")); });
  };

  main.append(el("h3", {}, "Pix no Brasil · " + month(dates[i])), el("div", { class: "kpis" },
    metric("Número de Pix", number(now.quantity) + " bi", change(now.quantity12)),
    metric("Valor total", "R$ " + number(now.value / 1000) + " tri", change(now.value12)),
    metric("Valor médio de um Pix", "R$ " + whole(now.average), "Pessoas e empresas")),
  note("O valor total não é renda nem consumo. O mesmo dinheiro pode passar por vários Pix no mês, e transferências entre contas da mesma pessoa também contam."));

  const measures = { quantity: ["Número de Pix", "bilhões", "bilhões por mês", 2], value: ["Valor dos Pix", "R$ bi", "R$ bilhões por mês, sem descontar a inflação", 0],
    average: ["Valor médio de um Pix", "R$", "R$, sem descontar a inflação", 2], fraud: ["Fraudes aceitas a cada 100 mil Pix", "a cada 100 mil", "contestações aceitas a cada 100 mil Pix", 2],
    returned: ["Dinheiro de fraudes devolvido", "%", "% do valor contestado e aceito", 1] };
  main.append(el("div", { class: "filters" }, select("pix-metric", "Histórico do Brasil", Object.entries(measures).map(([k, [name]]) => [k, name]), "quantity")));
  const key = state["pix-metric"], [title, unit, caption, digits] = measures[key];
  chart(title + " · Brasil", [{ name: "Brasil", rows: country.filter(r => finite(r[key])).map(r => ({ date: r.date, value: r[key] })) }], unit, caption, digits,
    key === "fraud" || key === "returned" ? [note("São os casos em que quem pagou reclamou e o banco de quem recebeu aceitou a contestação. Golpes não reclamados ficam fora.")] : []);

  const known = country.slice(0, i + 1).findLast(r => finite(r.fraud));
  if (known) main.append(el("h3", {}, "Fraudes no Pix · " + month(known.date)), el("div", { class: "kpis" },
    metric("Contestações aceitas", whole(known.accepted), number(known.fraud) + " a cada 100 mil Pix"),
    metric("Valor dessas contestações", "R$ " + one(known.lost) + " mi", "No mês"),
    metric("Dinheiro devolvido", one(known.returned) + "%", "Do valor das contestações aceitas")),
  note("Caiu em um golpe? Conteste no aplicativo do seu banco o quanto antes. A devolução depende de ainda haver dinheiro na conta de quem recebeu."));

  const ended = quarters.filter(q => q <= dates[i]).at(-1), pay = meansRows(base, ended), end = q => q.slice(0, 5) + String(Number(q.slice(5, 7)) + 2).padStart(2, "0") + "-01";
  const span = q => month(q) + " a " + month(end(q)), year = q => (Number(q.slice(0, 4)) - 1) + q.slice(4);
  main.append(el("h3", {}, "Como o Brasil paga · " + span(ended)), el("div", { class: "jobs-table" }, table(pay, [["name", "Meio"],
    ["share", "Parte dos pagamentos (%)", one], ["before", "Um ano antes (%)", v => finite(v) ? one(v) : "—"], ["quantity", "Número (bi)", number], ["value", "Valor (R$ bi)", whole]])),
  note("O número conta cada pagamento uma vez, seja de R$ 5 ou de R$ 5 milhões. A TED aparece pouco no número, mas move valores altos. Dinheiro em papel não entra, só os saques."));

  const { brazil, states } = stateRows(base, i);
  main.append(el("h3", {}, "Pix nos estados · " + month(dates[i])), el("div", { class: "jobs-table" }, table([brazil, ...states], [["name", "Estado"],
    ["each", "Pix por pessoa", one], ["average", "Valor médio (R$)", number], ["firms", "Recebidos por empresas (%)", one], ["value", "Total enviado (R$ bi)", one],
    ["growth", "Número em 12 meses (%)", v => finite(v) ? one(v) : "—"]])),
  note("Pix por pessoa divide os Pix enviados por pessoas físicas pelo número de pessoas que enviaram pelo menos um no mês. O valor médio também é só de pessoas físicas."),
  note("Os estados somam " + one(100 * brazil.quantity / 1000 / now.quantity) + "% dos Pix do país. Os feitos entre contas do mesmo banco não aparecem por estado."));

  const names = places.map(p => [p.id, p.name]).sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  const local = { each: ["Pix por pessoa no mês", "Pix", "Pix enviados por pessoa que usou", 1], average: ["Valor médio enviado por pessoas", "R$", "R$, sem descontar a inflação", 2],
    firms: ["Pix recebidos por empresas", "%", "% dos Pix recebidos", 1] };
  main.append(el("div", { class: "filters" }, select("pix-state", "Estado", names, "SP"), select("pix-other", "Comparar com", [["BR", "Brasil"], ...names], "BR"),
    select("pix-local", "Histórico do estado", Object.entries(local).map(([k, [name]]) => [k, name]), "each")));
  const history = dates.map((_, j) => stateRows(base, j)), field = state["pix-local"], spec = local[field];
  const chosen = [...new Set([state["pix-state"], state["pix-other"]])].map(id => ({ id, name: id === "BR" ? "Brasil" : places.find(p => p.id === id).name }));
  const pick = (j, id) => id === "BR" ? history[j].brazil : history[j].states.find(s => s.id === id), me = pick(i, chosen[0].id);
  chart(spec[0] + " · " + chosen.map(c => c.name).join(" e "), chosen.map(c => ({ name: c.name, rows: dates.map((date, j) => ({ date, value: pick(j, c.id)[field] })) })), spec[1], spec[2], spec[3],
    [note(me.name + " em " + month(dates[i]) + ": " + number(me[field], spec[3]) + (spec[1] === "%" ? "%" : "") + ", " + position(states, field, me[field]) + "º entre os estados.")]);
  main.append(averagesTable({ el, note, table, number }, [["Número (bilhões)", "quantity"], ["Valor (R$ bilhões)", "value"], ["Valor médio (R$)", "average"]].map(([name, k]) => ({ name, values: country.slice(0, i + 1).map(r => r[k]) })),
    { period: month(dates[i]), first: "Pix no Brasil", text: "São médias por mês, sem descontar a inflação." }));

  const headers = { date: "Mês", id: "Sigla", name: "Localidade", sent_people: "Pix enviados por pessoas", value_people: "Valor enviado por pessoas (R$)", payers: "Pessoas que enviaram",
    sent_firms: "Pix enviados por empresas", value_firms: "Valor enviado por empresas (R$)", received: "Pix recebidos por pessoas", received_firms: "Pix recebidos por empresas", source: "Fonte" };
  const byState = dates.flatMap((date, j) => places.map(p => ({ date, id: p.id, name: p.name, ...Object.fromEntries(Object.entries(base.states[p.id]).map(([k, v]) => [k, v[j]])), source })));
  const national = { date: "Mês", quantity: "Número de Pix (bilhões)", value: "Valor (R$ bilhões)", average: "Valor médio (R$)", accepted: "Contestações de fraude aceitas",
    fraud: "Contestações aceitas a cada 100 mil Pix", lost: "Valor das contestações aceitas (R$ milhões)", returned: "Valor devolvido (%)", source: "Fonte" };
  const byMonth = country.map(r => ({ ...Object.fromEntries(Object.keys(national).map(k => [k, r[k]])), source }));
  const panel = details("Detalhes técnicos",
    note("O total do Brasil inclui os Pix liquidados no sistema do Banco Central e os feitos dentro do mesmo banco, com ordens de pagamento e devoluções. O Banco Central pode revisar esses números."),
    note("Os dados por estado somam os municípios e só têm o Pix liquidado no sistema do Banco Central. O estado é o de quem envia ou recebe, conforme a coluna. Uma parte pequena não tem município informado e fica fora."),
    note("A linha Brasil da tabela dos estados é a soma dos 27. Por isso, difere do total do país."),
    note("As fraudes são as contestações aceitas no Mecanismo Especial de Devolução. A taxa usa só os Pix liquidados no sistema do Banco Central. Os dados começam em janeiro de 2022 e costumam sair depois dos demais."),
    note("Os outros meios de pagamento são trimestrais e saem cerca de dois meses após o fim do trimestre."),
    note("O Pix começou em novembro de 2020. Coleta em " + asOf.split("-").reverse().join("/") + ", com dados até " + month(dates[last]) + "."),
    el("div", { class: "actions" }, el("a", { href: "https://dadosabertos.bcb.gov.br/dataset/pix", target: "_blank", rel: "noopener" }, "Banco Central · Pix"),
      el("a", { href: "https://dadosabertos.bcb.gov.br/dataset/estatisticas-meios-pagamentos", target: "_blank", rel: "noopener" }, "Banco Central · Meios de pagamento")));
  panel.className = "technical-details";
  main.append(el("div", { class: "actions" }, el("a", { class: "text-link", href: shareHash("comparison", { "comparison-view": "portrait", "portrait-state": chosen[0].id }) }, "Ver o retrato do estado")),
    el("div", { class: "actions" }, download("Baixar Brasil, todos os meses · CSV", byMonth, "pix-brasil.csv", undefined, k => national[k]),
      download("Baixar os 27 estados, todos os meses · CSV", byState, "pix-estados.csv", undefined, k => headers[k])), panel);
}
