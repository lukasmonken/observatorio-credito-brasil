import { colors, finite, monthNumber, periodRows } from "./model.js";

const calendarURL = "https://www.anbima.com.br/feriados/feriados.asp";
const segments = { Total: "Total", PF: "Pessoas físicas", PJ: "Pessoas jurídicas" };
const measures = ["Volume mensal", "Média por dia útil", "Com ajuste sazonal"];
const chartsByMeasure = {
  mom: ["Variação mensal", "%", ["mom_pct", "daily_mom_pct", "adjusted_mom_pct"]],
  yoy: ["Variação interanual", "%", ["yoy_pct", "daily_yoy_pct", "adjusted_yoy_pct"]],
  levels: ["Volume original e ajustado", "R$ bilhões", ["original", "adjusted"]],
  daily: ["Média por dia útil", "R$ bilhões por dia útil", ["daily_average"]],
  sum_ytd: ["Acumulado no ano", "R$ bilhões", ["sum_ytd"]],
  sum12: ["Acumulado em 12 meses", "R$ bilhões", ["sum12"]],
};

function change(current, previous) {
  return finite(current) && finite(previous) && previous !== 0 ? (current / previous - 1) * 100 : null;
}

// Usar a referência exata de cada série, mesmo se a outra ainda não foi publicada.
export function concessionRows(raw, adjusted) {
  const byMonth = rows => new Map(rows.map(r => [monthNumber(r.date), r]));
  const original = byMonth(raw), seasonal = byMonth(adjusted);
  const months = [...new Set([...original.keys(), ...seasonal.keys()])].sort((a, b) => a - b);
  return months.map(m => {
    const r = original.get(m), a = seasonal.get(m);
    return {
      date: r?.date ?? a.date,
      original: r?.original ?? null,
      mom_pct: r?.mom_pct ?? null, yoy_pct: r?.yoy_pct ?? null,
      business_days: r?.business_days ?? null,
      daily_average: r?.daily_average ?? null,
      daily_mom_pct: change(r?.daily_average, original.get(m - 1)?.daily_average),
      daily_yoy_pct: change(r?.daily_average, original.get(m - 12)?.daily_average),
      adjusted: a?.original ?? null,
      adjusted_mom_pct: a?.mom_pct ?? null, adjusted_yoy_pct: a?.yoy_pct ?? null,
      sum_ytd: r?.sum_ytd ?? null, sum12: r?.sum12 ?? null,
    };
  });
}

export function concessionExport(rows, raw, seasonal, manifest) {
  return rows.map(r => ({
    segment: raw.segment, ...r, unit: raw.unit, daily_unit: "R$ milhões por dia útil",
    code: raw.code, adjusted_code: seasonal.code, source: raw.source,
    source_url: raw.source_url, adjusted_url: seasonal.source_url, calendar_url: calendarURL,
    snapshot_id: manifest.snapshot_id, collection_date: manifest.as_of,
  }));
}

export function renderConcessions(main, data, ui) {
  const { el, state, select, periodShortcuts, note, message, month, number, details, charts, table, download, link, pageHash } = ui;
  const filters = el("div", { class: "filters concessions-filters" },
    select("segment", "Segmento", Object.entries(segments), "Total"));
  main.append(el("h3", {}, "Novas operações de crédito"),
    note("Crédito livre e direcionado. A média por dia útil leva em conta a duração do mês. O Banco Central calcula o ajuste sazonal de cada segmento."), filters);
  const specs = data.catalog.filter(s => s.classification === "Concessões" && s.segment === state.segment);
  const raw = specs.find(s => s.seasonally_adjusted === false);
  const seasonal = specs.find(s => s.seasonally_adjusted === true);
  if (!raw || !seasonal) {
    main.append(message("Esta coleta ainda não inclui as séries ajustadas. Consulte os volumes mensais na aba Indicadores de crédito."));
    return;
  }
  const all = concessionRows(data.rows.filter(r => r.code === raw.code), data.rows.filter(r => r.code === seasonal.code));
  if (!all.length) {
    main.append(message("Sem concessões para este segmento na coleta atual."));
    return;
  }
  const options = rows => [...rows].reverse().map(r => [r.date, month(r.date)]);
  filters.append(
    select("concessionsstart", "Início do histórico", options(all), (all.at(-36) || all[0]).date),
    select("concessionsend", "Fim do histórico", options(all), all.at(-1).date),
    periodShortcuts("concessions", all.map(r => r.date)));
  if (state.concessionsstart > state.concessionsend) {
    main.append(message("O início do histórico deve ser anterior ou igual ao fim.", "alert"));
    return;
  }
  const rows = periodRows(all, state.concessionsstart, state.concessionsend);
  filters.append(select("concessions-reference", "Referência do resumo", options(rows), rows.at(-1).date));
  const ref = rows.find(r => r.date === state["concessions-reference"]);
  const previous = all.find(r => monthNumber(r.date) === monthNumber(ref.date) - 1);
  const lastYear = all.find(r => monthNumber(r.date) === monthNumber(ref.date) - 12);
  const bn = v => finite(v) ? number(v / 1000) : "—";
  const money = v => finite(v) ? "R$ " + bn(v) + " bi" : "Sem dados";
  const pct = v => finite(v) ? (v > 0 ? "+" : "") + number(v) + "%" : "—";
  const dayText = row => finite(row?.business_days) ? month(row.date) + " (" + row.business_days + " dias úteis)" : "";
  const interval = [dayText(ref) || month(ref.date), dayText(previous), dayText(lastYear)].filter(Boolean).join(" · ");
  main.append(el("div", { class: "summary-range" },
    el("span", {}, interval),
    rows.length === all.length ? null : el("a", { href: pageHash("credit", {
      concessionsstart: all[0].date, concessionsend: all.at(-1).date,
    }) }, "Ver histórico desde " + month(all[0].date))));
  const cards = el("div", { class: "kpis summary-cards concessions-cards" });
  for (const [i, key] of ["original", "daily_average", "adjusted"].entries()) {
    const annual = ref[chartsByMeasure.yoy[2][i]], monthly = ref[chartsByMeasure.mom[2][i]];
    cards.append(el("article", { class: "kpi" },
      el("h4", { class: "label" }, measures[i]),
      el("div", { class: "value" }, money(ref[key])),
      el("small", {}, pct(annual) + " em um ano"),
      el("small", {}, pct(monthly) + " no mês")));
  }
  main.append(cards, el("p", { class: "note" },
    "Volume acumulado até " + month(ref.date) + " · ",
    el("strong", {}, money(ref.sum_ytd)), " no ano · ",
    el("strong", {}, money(ref.sum12)), " em 12 meses."));
  const box = el("section", {class: "chart-wrap concessions-chart"},
    select("concessions-chart", "Medida do histórico", Object.entries(chartsByMeasure).map(([key, [label]]) => [key, label]), "mom"));
  const [title, unit, keys] = chartsByMeasure[state["concessions-chart"]];
  const labels = keys.length === 3 ? measures : keys.length === 2 ? [measures[0], measures[2]] : [title];
  const heading = "Concessões · " + segments[state.segment] + " · " + title;
  const plot = el("div", { class: "chart", role: "group", "aria-label": heading }, "Carregando gráfico…");
  const traces = keys.map((metric, i) => ({
    metric, name: labels[i], color: colors[Math.max(0, measures.indexOf(labels[i]))], unit,
    rows: rows.map(r => ({ date: r.date, [metric]: finite(r[metric]) ? r[metric] / (unit === "%" ? 1 : 1000) : null })),
  }));
  const period = month(rows[0].date) + "–" + month(rows.at(-1).date);
  const source = "BCB/SGS " + raw.code + (keys.some(k => k.startsWith("adjusted")) ? " e " + seasonal.code : "")
    + (keys.some(k => k.startsWith("daily")) ? " · Dias úteis da ANBIMA" : "");
  box.append(plot, note(`${source} · ${period} · ${unit}`),
    details("Ver histórico em tabela", table(rows, [["date", "Referência", month],
      ...keys.map((key, i) => [key, labels[i] + " (" + unit + ")", unit === "%" ? number : bn]),
      ["business_days", "Dias úteis", v => number(v, 0)]])));
  main.append(box);
  charts().then(c => c.drawLines(plot, traces, [unit], {title: heading, source, period, asOf: data.manifest.as_of}))
    .catch(() => {
      if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico em tabela.", "error"));
    });
  main.append(download("Baixar concessões · CSV", concessionExport(rows, raw, seasonal, data.manifest),
    "concessoes-" + state.segment.toLowerCase() + ".csv"),
    note("O CSV contém todas as medidas do segmento no intervalo selecionado, com valores correntes em R$ milhões e variações em %."),
    details("Fontes e metodologia das concessões",
      note("A média diária é calculada pelo Observatório. Dividimos o volume sem ajuste sazonal pelos dias de segunda a sexta, excluindo os feriados do calendário financeiro nacional da ANBIMA. Outros efeitos sazonais podem permanecer."),
      note("Para comparar meses consecutivos, consulte também a série com ajuste sazonal do BCB. Os ajustes de PF, PJ e total são independentes e podem ser revisados. A soma dos segmentos ajustados pode divergir do total."),
      note("A comparação anual usa o mesmo mês do ano anterior. Os acumulados somam apenas volumes originais de janelas completas, mesmo que o histórico visível comece depois. O traço indica comparação indisponível."),
      el("div", {class: "actions"}, link("Volume original · SGS " + raw.code, raw.source_url),
        link("Ajuste sazonal · SGS " + seasonal.code, seasonal.source_url),
        link("Calendário da ANBIMA", calendarURL))));
}
