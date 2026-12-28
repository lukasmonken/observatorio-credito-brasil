import {
  finite, lagPairs, monthDate, monthNumber, pearson, rollingPearson, rollingWindows, uncertainty, unit,
} from "./model.js";
import { accountingChange, coversAccountingChange } from "./credit-context.js";

const preference = ["diff_pp", "diff12_pp", "real_yoy_pct", "yoy_pct", "mom_pct", "original"];
const yearly = new Set(["diff12_pp", "real_yoy_pct", "yoy_pct"]);
const csvLabels = {
  window_start: "Início de Y", window_end: "Fim de Y", window_months: "Janela (meses)",
  lag_months: "Defasagem de X (meses)", n: "Pares válidos", r: "Correlação de Pearson",
  status: "Situação", x_start: "Início de X", x_end: "Fim de X",
  x_code: "SGS de X", x_name: "Indicador X", x_metric: "Transformação de X", x_unit: "Unidade de X",
  y_code: "SGS de Y", y_name: "Indicador Y", y_metric: "Transformação de Y", y_unit: "Unidade de Y",
  snapshot_id: "Identificador da coleta",
};

function controls(main, data, ui) {
  const { state, select, el, byCode, series, period, render } = ui;
  const indicators = data.catalog.filter(s => s.frequency !== "Q").map(s => [s.code, s.name]);
  const filters = el("div", { class: "filters relation-series" });
  const axes = ["x", "y"].map(axis => {
    const key = "relation-" + axis;
    const indicator = select(key, axis === "x" ? "Indicador X" : "Indicador Y", indicators, axis === "x" ? 432 : 21084);
    const spec = byCode.get(Number(state[key]));
    const allowed = spec.allowed_transforms.filter(m => preference.includes(m));
    const metric = select(key + "m", "Transformação de " + axis.toUpperCase(),
      allowed.map(m => [m, data.labels[m]]), preference.find(m => allowed.includes(m)));
    filters.append(indicator, metric);
    const measure = state[key + "m"];
    return {
      spec, measure, unit: unit(spec, measure, data.manifest),
      rows: series.get(spec.code).map(r => ({ date: r.date, value: r[measure] })),
    };
  });
  const timeline = period("relations");
  timeline.classList.add("relation-period");
  state.lag ??= 6;
  const lagLabel = lag => lag + (lag === 1 ? " mês" : " meses");
  const currentLag = el("span", { class: "lag-value" }, lagLabel(state.lag));
  timeline.append(
    el("label", { for: "lag" },
      el("span", {}, "Defasagem de X · ", currentLag),
      el("input", {
        id: "lag", type: "range", min: 0, max: 24, step: 1, value: state.lag,
        oninput: e => { currentLag.textContent = lagLabel(Number(e.target.value)); },
        onchange: e => { state.lag = Number(e.target.value); render(); },
      })),
    select("relation-window", "Janela móvel", rollingWindows.map(m => [m, m + " meses"]), 36),
  );
  main.append(filters, timeline);
  return axes;
}

function reason(row, months) {
  if (row.n < months) return "Pares incompletos";
  return finite(row.r) ? "Calculada" : "Série constante";
}

const shift = (date, lag) => monthDate(monthNumber(date) - lag);
function exportName(spec) {
  const name = spec.short_name || spec.name;
  return name.length > 74 ? name.slice(0, 73) + "…" : name;
}

// Situações em que uma correlação alta pode não significar ligação entre as séries.
function cautions(x, y, range) {
  const slow = [["X", x], ["Y", y]].filter((_, i) => range?.slow[i]).map(([name]) => name);
  const long = [["X", x], ["Y", y]].filter(([, axis]) => yearly.has(axis.measure)).map(([name]) => name);
  const list = names => names.join(" e ") + (names.length > 1 ? " mudam" : " muda");
  return [
    slow.length ? list(slow) + " devagar de um mês para o outro. Duas séries que só sobem ou só descem no período parecem ligadas mesmo sem relação." +
      (slow.length === 2 || !long.length ? " Compare também com a variação mensal, quando houver." : "") : null,
    long.length ? "Na medida em 12 meses de " + long.join(" e ") + ", meses vizinhos repetem 11 dos 12 meses. Isso aumenta a chance de coincidência." : null,
  ].filter(Boolean).join(" ");
}

function rollingExport(rows, x, y, meta, snapshotId) {
  return rows.map(row => ({
    window_start: row.start, window_end: row.date, window_months: meta.months, lag_months: meta.lag,
    n: row.n, r: row.r, status: reason(row, meta.months),
    x_start: shift(row.start, meta.lag), x_end: shift(row.date, meta.lag),
    x_code: x.spec.code, x_name: x.spec.name, x_metric: x.measure, x_unit: x.unit,
    y_code: y.spec.code, y_name: y.spec.name, y_metric: y.measure, y_unit: y.unit,
    snapshot_id: snapshotId,
  }));
}

function plot(parent, label, ui, draw) {
  const node = ui.el("div", { class: "chart", role: "group", "aria-label": label }, "Carregando gráfico…");
  parent.append(node);
  ui.charts().then(charts => draw(charts, node)).catch(() => {
    if (node.isConnected) node.textContent = "Não foi possível carregar o gráfico.";
  });
}

function movingChart(main, data, ui, x, y, pairs, rows, meta) {
  const { el, month, number, note, message, details, table, download } = ui;
  const { months, lag } = meta;
  const panel = el("section", { id: "rolling-correlation", class: "chart-wrap", "aria-labelledby": "rolling-title" });
  main.append(panel);
  const latest = rows.findLast(row => finite(row.r));
  const r = pearson(pairs), range = uncertainty(pairs);
  const format = value => number(value, 3);
  const span = (start, end) => month(start) + " a " + month(end);
  const overall = pairs.length ? span(pairs[0].date, pairs.at(-1).date) : "Sem pares no período";
  const align = lag === 0 ? "X e Y no mesmo mês." :
    `X antecede Y em ${lag} ${lag === 1 ? "mês" : "meses"}.`;
  panel.append(
    el("div", { class: "relation-stats" },
      el("div", {},
        el("h3", { id: "rolling-title" }, "Correlação móvel · " + months + " meses"), " ",
        el("strong", {}, format(latest?.r)), " ",
        el("span", {}, latest ? "Última calculada · " + span(latest.start, latest.date) : "Sem janela válida")),
      el("div", { id: "correlation" },
        el("h3", {}, "Correlação no período"), " ",
        el("strong", {}, format(r)), " ",
        el("span", {}, overall + " · n = " + pairs.length + (pairs.length === 1 ? " par" : " pares")), " ",
        el("small", { id: "correlation-range" }, !finite(r) ? pairs.length < 12 ? "São necessários 12 pares." : "Série constante."
          : finite(range?.low) ? "Faixa provável (95%): " + number(range.low) + " a " + number(range.high) + "." +
            (range.low <= 0 && range.high >= 0 ? " Inclui zero: pode não haver relação linear." : "")
            : "Sem faixa de incerteza: há pouca informação independente no período."))),
    note(align + " Cada ponto mostra a correlação de Pearson nos " + months + " meses terminados na data indicada para Y."),
  );
  const warning = finite(r) ? cautions(x, y, range) : "";
  if (warning) panel.append(message(warning, "alert"));
  if (!rows.length) {
    panel.append(message("Amplie o período para pelo menos " + months + " meses ou escolha uma janela menor."));
    return;
  }
  if (latest) {
    plot(panel, "Correlação móvel de Pearson", ui,
      (charts, node) => charts.drawRollingCorrelation(node, rows, {
        ...meta, title: "Correlação móvel · " + months + " meses", period: "Y · " + span(rows[0].start, rows.at(-1).date),
      }));
  } else {
    panel.append(message(rows.some(row => row.n === months)
      ? "Em todas as janelas completas, pelo menos uma das séries ficou constante. Tente outro período ou transformação."
      : "Nenhuma janela reúne todos os pares mensais. Reduza a janela ou ajuste o período e a defasagem."));
  }
  if (latest && latest !== rows.at(-1)) {
    const last = rows.at(-1);
    panel.append(note(`Em ${month(last.date)}, ${last.n < months ? "há " + last.n + " de " + months + " pares válidos" : "uma das séries ficou constante"}. A última correlação disponível é de ${month(latest.date)}.`));
  }
  const csvButton = download("Baixar correlação móvel · CSV",
    rollingExport(rows, x, y, meta, data.manifest.snapshot_id),
    `correlacao-movel-${x.spec.code}-${y.spec.code}-${months}m.csv`, undefined, key => csvLabels[key]);
  csvButton.id = "rolling-csv";
  panel.append(
    el("div", { class: "actions" }, csvButton),
    details("Ver janelas em tabela", table(rows.slice().reverse().map(row => ({
      ...row, xStart: shift(row.start, lag), xEnd: shift(row.date, lag), status: reason(row, months),
    })), [
      ["start", "Início de Y", month], ["date", "Fim de Y", month],
      ["xStart", "Início de X", month], ["xEnd", "Fim de X", month],
      ["n", "Pares válidos"], ["r", "Pearson (r)", format], ["status", "Situação"],
    ])),
  );
}

export function renderRelations(main, data, ui) {
  const { state, dates, el, note, number, message, table, link } = ui;
  const [x, y] = controls(main, data, ui);
  // Limitar as janelas ao calendário disponível, inclusive em links compartilhados.
  const start = state.relationsstart, end = state.relationsend;
  if (!start || !end || start > end) throw new Error("Selecione um período válido.");
  const first = start < dates[0] ? dates[0] : start;
  const last = end > dates.at(-1) ? dates.at(-1) : end;
  if (first > last) {
    main.append(message("Não há observações no intervalo selecionado."));
    return;
  }
  const lag = state.lag, months = Number(state["relation-window"]);
  const pairs = lagPairs(x.rows, y.rows, lag, first, last);
  const rows = rollingPearson(pairs, first, last, months);
  const meta = {
    lag, months, asOf: data.manifest.as_of,
    subtitle: `X · ${exportName(x.spec)} / Y · ${exportName(y.spec)}`,
    source: `BCB/SGS · X ${x.spec.code} (${data.labels[x.measure]}) · Y ${y.spec.code} (${data.labels[y.measure]}) · X(t−${lag}) e Y(t)`,
  };
  movingChart(main, data, ui, x, y, pairs, rows, meta);
  main.append(
    el("h3", {}, "Como interpretar"),
    el("p", {}, "Perto de +1, as séries tendem a variar na mesma direção. Perto de −1, em direções opostas. Perto de zero, a relação linear é fraca."),
    note("O filtro delimita os meses de Y. X pode começar antes. A janela exige um par válido por mês e variação nas duas séries. Uma lacuna indica que o cálculo ficou indisponível. O PIB trimestral fica fora da comparação mensal."),
    note("O número de pares (n) conta observações válidas. A faixa provável é uma aproximação: desconta a semelhança entre meses vizinhos e supõe uma relação linear estável, sem valores extremos. Vale para a correlação no período, não para cada ponto da janela móvel. A correlação não demonstra causalidade."),
  );
  const affected = [x, y].some((axis, index) => coversAccountingChange(axis.spec.code,
    pairs.map(p => ({ date: index ? p.date : shift(p.date, lag), value: index ? p.y : p.x })), "value"));
  if (affected) main.append(el("p", { class: "note" }, "A mudança contábil de janeiro de 2025 pode afetar a comparação da inadimplência ao longo do tempo. ",
    link("Estudo do Banco Central", accountingChange.source)));
  if (pairs.length) {
    const panel = el("section", { class: "chart-wrap relation-scatter" }, el("h3", {}, "Dispersão dos pares mensais"));
    main.append(panel);
    plot(panel, "Dispersão dos pares mensais de X e Y", ui,
      (charts, node) => charts.drawScatter(node, pairs, x.unit, y.unit, {
        source: meta.source, subtitle: meta.subtitle, title: "Relações e defasagens", lag, asOf: meta.asOf,
        period: ui.month(pairs[0].date) + "–" + ui.month(pairs.at(-1).date),
      }));
  }
  const lags = Array.from({ length: 25 }, (_, k) => {
    const sample = lagPairs(x.rows, y.rows, k, first, last);
    return { lag: k, start: sample[0]?.date, end: sample.at(-1)?.date, n: sample.length, r: pearson(sample) };
  });
  main.append(el("h3", {}, "Defasagens no período selecionado"),
    note("Escolha a defasagem por um motivo econômico antes de olhar a tabela. Entre 25 opções, a maior correlação pode ser coincidência."),
    note("A tabela usa o período inteiro de Y. O número de pares pode mudar conforme a defasagem. Tendência, sazonalidade e autocorrelação podem influenciar os resultados."),
    table(lags, [["lag", "Defasagem (meses)"], ["start", "Primeiro Y", ui.month], ["end", "Último Y", ui.month],
      ["n", "Pares válidos"], ["r", "Pearson (r)", v => number(v, 3)]]));
}
