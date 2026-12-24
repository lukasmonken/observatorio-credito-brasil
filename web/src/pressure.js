import { accountingChange } from "./credit-context.js";
import { colors, finite, monthDate, monthNumber } from "./model.js";

export const components = [
  { code: 29037, key: "debt", name: "Endividamento" },
  { code: 29034, key: "service", name: "Renda comprometida" },
  { code: 21084, key: "arrears", name: "Inadimplência" },
];

// Cada medida vai de 0, no menor nível da amostra, a 100, no maior. O indicador é a média simples.
// Só entram meses com as três medidas. Nenhum valor é estimado.
export function pressure(series) {
  const values = components.map(c => new Map((series.get(c.code) || [])
    .filter(r => finite(r.original)).map(r => [r.date, r.original])));
  const dates = [...values[0].keys()].filter(d => values.every(v => v.has(d))).sort();
  const ranges = values.map(v => {
    let min = dates[0], max = dates[0];
    for (const d of dates) {
      if (v.get(d) <= v.get(min)) min = d;
      if (v.get(d) >= v.get(max)) max = d;
    }
    return { min: { date: min, value: v.get(min) }, max: { date: max, value: v.get(max) } };
  });
  if (dates.length < 24 || ranges.some(r => r.max.value === r.min.value)) return null;
  const rows = dates.map(date => {
    const row = { date };
    components.forEach(({ key }, i) => {
      const { min, max } = ranges[i];
      row[key] = values[i].get(date);
      row[key + "_position"] = 100 * (row[key] - min.value) / (max.value - min.value);
    });
    row.index = (row.debt_position + row.service_position + row.arrears_position) / 3;
    row.without_arrears = (row.debt_position + row.service_position) / 2;
    return row;
  });
  return { rows, ranges };
}

export function renderPressure(main, data, ui) {
  const { el, state, series, select, metric, month, number, note, message, details, charts, table, download, link } = ui;
  const result = pressure(series);
  if (!result) {
    main.append(message("Faltam dados para calcular o indicador nesta publicação."));
    return;
  }
  const { rows, ranges } = result, byDate = new Map(rows.map(r => [r.date, r]));
  main.append(el("div", { class: "filters" },
    select("pressure-date", "Referência", [...rows].reverse().map(r => [r.date, month(r.date)]))));
  const row = byDate.get(state["pressure-date"]);
  const before = byDate.get(monthDate(monthNumber(row.date) - 12));
  const score = value => finite(value) ? number(value, 1) : "—";
  const percent = value => finite(value) ? number(value) + "%" : "—";
  const start = month(rows[0].date), end = month(rows.at(-1).date);
  const compared = key => before ? "Um ano antes: " + percent(before[key]) : "";

  main.append(el("h3", {}, "Pressão financeira das famílias · " + month(row.date)),
    el("div", { class: "kpis" },
      metric("Indicador, de 0 a 100", score(row.index), before ? "Um ano antes: " + score(before.index) : ""),
      ...components.map(c => metric(c.name, percent(row[c.key]), compared(c.key)))),
    note("Cálculo deste site, não é estatística oficial. Junta quanto as famílias devem, quanto da renda vai para as dívidas e quanto do crédito está em atraso. Em cada medida, 0 é o menor nível desde " + start + " e 100 é o maior. O indicador é a média das três."));

  main.append(table(components.map((c, i) => ({ name: c.name, value: row[c.key], position: row[c.key + "_position"],
    low: ranges[i].min.value, low_date: ranges[i].min.date,
    high: ranges[i].max.value, high_date: ranges[i].max.date })),
  [["name", "Medida"], ["value", "Valor (%)", number], ["position", "De 0 a 100", score], ["low", "Menor (%)", number],
    ["low_date", "Mês do menor", month], ["high", "Maior (%)", number], ["high_date", "Mês do maior", month]]));

  const history = rows.filter(r => r.date <= row.date), title = "Evolução da pressão financeira";
  const period = start + " a " + month(row.date), unit = "0 a 100";
  const crosses = row.date >= accountingChange.date;
  const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
  const section = el("section", { class: "chart-wrap" }, el("h3", {}, title), plot,
    note("Cálculo próprio com BCB/SGS 29037, 29034 e 21084 · " + period));
  if (crosses) {
    plot.setAttribute("aria-describedby", "pressure-accounting");
    section.append(el("div", { class: "methodology-break", id: "pressure-accounting", role: "note" },
      el("strong", {}, accountingChange.label),
      el("p", {}, "Uma nova regra pode elevar a inadimplência sem novos atrasos. Por isso, a segunda linha deixa essa medida de fora. Em " +
        month(row.date) + ", ela marca " + score(row.without_arrears) + ", e o indicador completo, " + score(row.index) + ". ",
      link("Estudo do Banco Central", accountingChange.source))));
  }
  main.append(section);
  const traces = [["index", "Indicador completo"], ["without_arrears", "Sem a inadimplência"]]
    .map(([key, name], i) => ({ name, color: colors[i], unit, metric: key, rows: history, methodologyBreak: crosses && !i }));
  charts().then(c => c.drawLines(plot, traces, [unit], {
    title: "Pressão financeira das famílias", source: "Cálculo próprio com dados do BCB/SGS", period,
    asOf: data.manifest.as_of, methodologyBreak: crosses ? accountingChange : undefined,
  })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("O gráfico não carregou. Confira a tabela abaixo.", "error"));
  });

  const headers = { date: "Mês", index: "Indicador (0 a 100)", without_arrears: "Sem a inadimplência (0 a 100)",
    debt: "Endividamento (%)", service: "Renda comprometida (%)", arrears: "Inadimplência (%)",
    debt_position: "Endividamento (0 a 100)", service_position: "Renda comprometida (0 a 100)",
    arrears_position: "Inadimplência (0 a 100)", source: "Fonte", snapshot_id: "Versão da coleta" };
  const exported = history.map(r => ({ ...r, source: "Cálculo próprio com BCB/SGS 29037, 29034 e 21084", snapshot_id: data.manifest.snapshot_id }));
  const panel = details("Detalhes técnicos",
    note("Endividamento: dívida das famílias dividida pela renda de 12 meses. Renda comprometida: parte da renda mensal usada para pagar dívidas, com ajuste sazonal. Inadimplência: parte do crédito às pessoas físicas com atraso acima de 90 dias, sem ajuste sazonal."),
    note("O cálculo é (valor − menor nível) ÷ (maior nível − menor nível) × 100, com pesos iguais. A comparação usa todos os meses de " + start + " a " + end + ", mesmo ao escolher uma referência anterior. Por isso, um novo recorde ou uma revisão da fonte muda também os resultados passados."),
    note("O valor 100 indica que as três medidas estão no maior nível do período. Não significa que todas as famílias estão em dificuldade, não indica um limite e não prevê calotes. As medidas são médias do país e não mostram diferenças por renda ou região."),
    note("O mês mais recente é o último com as três medidas. Endividamento e renda comprometida costumam sair depois da inadimplência."),
    el("div", { class: "actions" }, ...components.map(c =>
      link(c.name + " · SGS " + c.code, data.catalog.find(s => s.code === c.code).source_url))));
  panel.className = "technical-details";
  main.append(details("Ver histórico em tabela", table([...history].reverse(), [["date", "Mês", month], ["index", "Indicador", score],
    ["without_arrears", "Sem a inadimplência", score], ...components.map(c => [c.key, c.name + " (%)", number])])),
  download("Baixar indicador · CSV", exported, "pressao-financeira-familias.csv", undefined, key => headers[key]), panel);
}
