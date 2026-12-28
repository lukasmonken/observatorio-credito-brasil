import { amount, colors, columnLabel, finite, monthDate, monthNumber, number, readable } from "./model.js";
import { accountingChange, coversAccountingChange } from "./credit-context.js";
import { laborPeriod } from "./labor.js";

// Meses civis inteiros em exercício. Maio de 2016 é um mês de transição.
// Um mandato sem fim aparece quando a base chega ao primeiro mês dele.
export const governments = [
  { id: "mandato-2027", name: "Mandato iniciado em 2027", start: "2027-01-01" },
  { id: "lula-3", name: "Lula III", start: "2023-01-01", end: "2026-12-01" },
  { id: "bolsonaro", name: "Bolsonaro", start: "2019-01-01", end: "2022-12-01" },
  { id: "temer", name: "Temer", start: "2016-06-01", end: "2018-12-01" },
  { id: "dilma-2", name: "Dilma II", start: "2015-01-01", end: "2016-04-01" },
  { id: "dilma-1", name: "Dilma I", start: "2011-01-01", end: "2014-12-01" },
];
export function availableGovernments(rows) {
  const last = rows.reduce((max, r) => r.date > max ? r.date : max, "");
  return governments.filter(g => g.start <= last).map(g => g.end ? g : { ...g, end: last, open: true });
}
export const measures = [
  { code: 433, name: "IPCA acumulado", method: "compound" },
  { code: 432, name: "Selic média", method: "mean", line: "Meta Selic no fim de cada mês" },
  { code: 22109, name: "Crescimento do PIB", method: "growth", quarterly: true },
  { code: 24364, name: "Crescimento do IBC-Br", method: "growth" },
  { code: 24369, name: "Desocupação no fim do período", rolling: true },
  { code: 3698, name: "Dólar médio", method: "mean", line: "Dólar comercial · média de cada mês" },
  { code: 13762, name: "Dívida bruta no fim do período (% do PIB)" },
  { code: 4513, name: "Dívida líquida no fim do período (% do PIB)" },
  { code: 20622, name: "Crédito no fim do período (% do PIB)" },
  { code: 21084, name: "Inadimplência PF no fim do período" },
  { code: 188, name: "INPC acumulado", method: "compound" },
  { code: 189, name: "IGP-M acumulado", method: "compound" },
];
const methods = {
  compound: "O acumulado compõe as variações mensais desde o primeiro mês, inclusive.",
  growth: "A variação compara cada índice de volume com ajuste sazonal ao da referência anterior ao início da janela. O resultado mede o crescimento entre dois pontos.",
  mean: "Os cartões mostram a média simples das referências mensais. Cada mês recebe o mesmo peso.",
  last: "Os cartões mostram a última observação de cada janela. O gráfico mostra a trajetória inteira.",
};
const unitCount = (n, unit) => n + " " + (n === 1 ? unit.toLowerCase()
  : unit === "Mês" ? "meses" : unit === "Trimestre" ? "trimestres" : "trimestres móveis");
export const monthsText = n => unitCount(n, "Mês");
const slots = ["A", "B"];

export function comparePeriods(data, code, ranges, mode) {
  if (ranges.length !== 2 || ranges.some(p => p.start > p.end))
    return { error: "Confira as datas. O fim de cada período deve ser igual ou posterior ao início." };
  const measure = measures.find(m => m.code === code);
  const spec = data.catalog.find(s => s.code === code);
  const observations = data.rows.filter(r => r.code === code);
  if (!measure || !spec || !observations.length) return { error: "Indicador indisponível nesta coleta." };
  const { quarterly, rolling, method = "last" } = measure;
  const elapsedUnit = quarterly ? "Trimestre" : rolling ? "Trimestre móvel" : "Mês";
  const step = quarterly ? 3 : 1;
  const byMonth = new Map(observations.map(r => [monthNumber(r.date), r.original]));
  if (byMonth.size !== observations.length) return { error: "Há referências duplicadas nesta série." };
  const latest = Math.max(...byMonth.keys()) + step - 1;
  const periods = ranges.map(({ name, start, end }, i) => {
    const first = monthNumber(start), last = monthNumber(end);
    // O PIB é datado no primeiro mês do trimestre. A PNAD usa o último.
    const from = quarterly ? Math.ceil(first / 3) * 3 : first + (rolling ? 2 : 0);
    const count = Math.floor((Math.min(last, latest) - from + 1) / step);
    return { slot: slots[i], name, from, count, partial: latest < last,
      requestedStart: start, requestedEnd: end };
  });
  const shorter = Math.min(...periods.map(p => p.count));
  if (shorter < 1) return { error: quarterly || rolling
    ? "Selecione ao menos um trimestre completo com dados em cada período."
    : "Selecione pelo menos um mês com dados em cada período." };
  const unit = ["compound", "growth"].includes(method) ? "%" : spec.unit;
  for (const p of periods) {
    p.shortened = mode === "matched" && p.count > shorter;
    if (p.shortened) p.count = shorter;
    p.start = monthDate(p.from - (rolling ? 2 : 0));
    p.end = monthDate(p.from + step * p.count - 1);
    if (method === "growth") {
      p.baseDate = monthDate(p.from - step);
      p.base = byMonth.get(p.from - step);
      if (!finite(p.base) || p.base <= 0) return {
        error: "Falta o índice de referência anterior ao período " + p.slot + ". Escolha um início posterior.",
      };
    }
    p.rows = [];
    let product = 1;
    for (let i = 0; i < p.count; i++) {
      const m = p.from + i * step, date = monthDate(m), original = byMonth.get(m);
      if (!finite(original)) return {
        error: "Falta a referência " + date.slice(5, 7) + "/" + date.slice(0, 4)
          + " no período " + p.slot + ". Escolha um intervalo com dados completos.",
      };
      const reference_period = quarterly ? (Math.floor(m % 12 / 3) + 1) + "º tri/" + date.slice(0, 4)
        : rolling ? laborPeriod(date) : date.slice(5, 7) + "/" + date.slice(0, 4);
      let value = original;
      if (method === "compound") {
        product *= 1 + original / 100;
        value = (product - 1) * 100;
      }
      if (method === "growth") value = (original / p.base - 1) * 100;
      p.rows.push({ date, reference_period, original, value });
    }
    p.summary = method === "mean" ? p.rows.reduce((sum, r) => sum + r.value, 0) / p.count : p.rows.at(-1).value;
  }
  const [a, b] = periods;
  const accounting = coversAccountingChange(code, [...a.rows, ...b.rows], "original");
  const reason = [accounting && accountingChange.label, a.count !== b.count && "Durações diferentes"]
    .filter(Boolean).join(" · ");
  const delta = reason ? null : b.summary - a.summary;
  return { periods, measure, spec, method, unit, elapsedUnit, delta, reason, accounting };
}

const headers = {
  period: "Período", position: "Posição no período", comparison: "Medida comparada",
  result: "Resultado do período", base_value: "Valor da base", caveat: "Limitação da comparação",
  requested_start: "Início solicitado", requested_end: "Fim solicitado",
  partial: "Últimas referências indisponíveis", shortened: "Duração igualada por corte",
};
export function periodExport(result, manifest) {
  const { periods, measure, spec, unit, reason } = result;
  return periods.flatMap(p => p.rows.map((row, index) => ({
    period: p.slot + " · " + p.name, window_start: p.start, window_end: p.end,
    requested_start: p.requestedStart, requested_end: p.requestedEnd, partial: p.partial, shortened: p.shortened,
    position: index + 1, code: spec.code, indicator: spec.name, ...row,
    original_unit: spec.unit, base_month: p.baseDate, base_value: p.base,
    comparison: measure.name, result: p.summary, unit, caveat: reason,
    source: spec.source, source_url: spec.source_url, snapshot_id: manifest.snapshot_id,
  })));
}

export function renderPeriods(main, data, ui) {
  const { el, state, select, note, message, month, details, charts, table, download, link } = ui;
  const span = p => month(p.start) + "–" + month(p.end);
  const terms = availableGovernments(data.rows);
  const choices = terms.map(g => [g.id, g.name + " · " + (g.open ? "desde " + month(g.start) : span(g))]);
  choices.push(["custom", "Escolher meses"]);
  const controls = el("div", { class: "filters period-filters" },
    select("period-code", "Indicador", measures.map(m => [m.code, m.name]), 433),
    select("period-a", "Período A", choices, "bolsonaro"),
    select("period-b", "Período B", choices, "lula-3"),
    select("period-window", "Duração", [["matched", "Mesma duração desde o início"], ["full", "Todo o período disponível"]], "matched"));
  main.append(controls);
  const dates = el("div", { class: "filters" });
  const months = [...new Set(data.rows.map(r => r.date))].sort().reverse().map(d => [d, month(d)]);
  const ranges = slots.map((slot, i) => {
    const key = "period-" + slot.toLowerCase();
    const preset = terms.find(g => g.id === state[key]);
    if (preset) {
      delete state[key + "-start"];
      delete state[key + "-end"];
      return preset;
    }
    const initial = governments.find(g => g.id === ["bolsonaro", "lula-3"][i]);
    dates.append(select(key + "-start", "Início de " + slot, months, initial.start),
      select(key + "-end", "Fim de " + slot, months, initial.end));
    return { name: "Personalizado", start: state[key + "-start"], end: state[key + "-end"] };
  });
  if (dates.children.length) main.append(dates);
  if (ranges.some(p => p.id === "dilma-2" || p.id === "temer"))
    main.append(note("Maio de 2016 foi um mês de transição. Os recortes de governo incluem só meses inteiros, com Temer a partir de junho, já no exercício interino."));
  const result = comparePeriods(data, Number(state["period-code"]), ranges, state["period-window"]);
  if (result.error) {
    main.append(message(result.error, "alert"));
    return;
  }
  const { periods, measure, spec, method, unit, elapsedUnit, delta, reason, accounting } = result;
  const [a, b] = periods;
  const rangeNote = p => span(p) + " · " + unitCount(p.count, elapsedUnit);
  const card = (label, value, extra) => el("article", { class: "kpi" },
    el("h4", { class: "label" }, label), el("div", { class: "value" }, value), el("small", {}, extra));
  const digits = spec.code === 3698 ? 4 : 2;
  const shown = (value, unit) => unit === "R$/US$" ? readable(value, unit) : amount(value, unit, digits);
  const halfStep = 0.5 * 10 ** -digits;
  const difference = !finite(delta) ? "—" : (delta >= halfStep ? "+" : "")
    + shown(Math.abs(delta) < halfStep ? 0 : delta, unit.startsWith("%") ? "p.p." : unit);
  main.append(el("div", { class: "kpis summary-cards period-cards" },
    periods.map(p => card(p.slot + " · " + p.name, shown(p.summary, unit), rangeNote(p))),
    card("Diferença · B menos A", difference, reason || measure.name)));
  const partial = periods.filter(p => p.partial).map(p => p.slot);
  const shortened = periods.find(p => p.shortened);
  const coverage = [
    partial.length && "Cobertura parcial em " + partial.join(" e ") + ".",
    shortened && "Ajustamos a duração de " + shortened.slot + " para " + unitCount(shortened.count, elapsedUnit) + " a partir do início.",
    measure.quarterly && "A comparação inclui apenas trimestres civis completos.",
  ].filter(Boolean);
  if (coverage.length) main.append(note(coverage.join(" ")));
  if (a.start <= b.end && b.start <= a.end) main.append(note("Os períodos comparados têm meses em comum."));
  if (accounting) main.append(el("div", { class: "methodology-break", role: "note" },
    el("strong", {}, accountingChange.label),
    el("p", {}, "A permanência dos créditos em atraso na carteira mudou. A diferença fica oculta quando há dados dos dois regimes. ",
      link("Estudo do Banco Central", accountingChange.source))));
  const title = measure.line || measure.name.replace(" no fim do período", "");
  const source = "BCB/SGS " + spec.code;
  const plot = el("div", { class: "chart", role: "group", "aria-label": title }, "Carregando gráfico…");
  const traces = periods.map((p, i) => ({
    name: p.slot + " · " + p.name, metric: "value", rows: p.rows, unit, color: colors[i],
  }));
  const history = Array.from({ length: Math.max(a.count, b.count) }, (_, i) => ({
    position: i + 1, dateA: a.rows[i]?.reference_period, valueA: a.rows[i]?.value,
    dateB: b.rows[i]?.reference_period, valueB: b.rows[i]?.value,
  }));
  main.append(el("section", { class: "chart-wrap period-chart" }, el("h3", {}, title), plot,
    note(source + " · " + methods[method]),
    details("Ver histórico em tabela", table(history, [["position", elapsedUnit],
      ["dateA", "Referência A"], ["valueA", "A (" + unit + ")", v => number(v, digits)],
      ["dateB", "Referência B"], ["valueB", "B (" + unit + ")", v => number(v, digits)]]))));
  const period = periods.map(p => p.slot + " " + span(p)).join(" · ");
  charts().then(c => c.drawLines(plot, traces, [unit], {
    elapsedUnit, title, source, period, asOf: data.manifest.as_of, subtitle: accounting ? accountingChange.label : "",
  })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico em tabela.", "error"));
  });
  main.append(download("Baixar períodos · CSV", periodExport(result, data.manifest), "comparacao-periodos.csv",
    undefined, key => headers[key] || columnLabel(key)),
    details("Como comparar os períodos",
      note("O eixo horizontal alinha as observações pela ordem dentro de cada período. Passe o cursor sobre o gráfico ou consulte a tabela para ver as datas de cada valor."),
      measure.quarterly ? note("Usamos só trimestres civis inteiros. O crescimento compara o volume final com o trimestre anterior ao primeiro incluído.") : null,
      measure.rolling ? note("Cada ponto cobre três meses inteiros dentro do intervalo. Trimestres móveis consecutivos compartilham dois meses.") : null,
      note("Mesma duração usa a quantidade de referências do menor recorte, a partir do início de cada um. Os últimos meses podem aguardar publicação. A diferença usa os valores antes do arredondamento."),
      note("As datas identificam meses completos de exercício. A comparação isolada não mede o efeito de uma gestão. Choques externos, sazonalidade e políticas anteriores podem alterar os números."),
      el("div", { class: "actions" }, link("Série " + source, spec.source_url),
        link("Mandatos · Casa Civil", "https://www.gov.br/casacivil/pt-br/acesso-a-informacao/receitas-e-despesas/acervos-de-mandatos-presidenciais-encerrados"),
        link("Transição de 2016 · Senado", "https://www12.senado.leg.br/noticias/materias/2016/08/31/a-trajetoria-politica-do-novo-presidente"),
        link("Posse de 2023 · Museu da República", "https://atom-museurepublica.museus.gov.br/index.php/luiz-inacio-lula-da-silva"))));
}
