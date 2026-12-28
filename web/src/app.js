import { averagesTable, lastMonths } from "./period-averages.js";
import { activeTopic, pageTopics, renderTopic } from "./extensions.js";
import { monthPicker } from "./month-picker.js";
import { outdated, reloadTo, resilient } from "./version.js";
import { renderInflationDetail } from "./inflation-detail.js";
import { renderIfdata } from "./ifdata.js";
import { unpackIfdata } from "./ifdata-format.js";
import { renderTreasury } from "./treasury.js";
import { renderConcessions } from "./concessions.js";
import { renderRelations } from "./relations.js";
import { renderFocus, renderFocusActual, focusSource } from "./focus.js";
import { renderAllPeriods } from "./all-periods.js";
import { renderPeriods } from "./periods.js";
import { nextReleases, dataText } from "./releases.js";
import { renderCalendar } from "./calendar.js";
import { renderMoney, supportsMoney } from "./money.js";
import { historyPanel } from "./history-context.js";
import { accountingChange, coversAccountingChange, cycleSource, inflationTarget, recessions } from "./credit-context.js";
import { el } from "./dom.js";
import { renderBulletin } from "./bulletin.js";
import { renderCalculators, toolBar, tools } from "./calculators.js";
import "./style.css";
import { creditIndicators, defaultOverviewCode, familyIndicators, overviewRows, panoramaValue } from "./panorama.js";
import { renderCalculator } from "./calculator.js";
import { renderPressure } from "./pressure.js";
import { laborPeriod, laborExport } from "./labor.js";
import { readShare, shareHash, pageKeys } from "./share.js";
import interpretations from "../../observatorio/interpretations.json" with { type: "json" };
import {
  compositionRows,
  monthNumber,
  monthDate,
  colors,
  eventLabels,
  finite,
  number,
  amount,
  readable,
  decimalText,
  periodPresets,
  periodRows,
  rebase,
  compareBase100,
  unit,
  embedTitle,
  incomeCommitmentCode,
  transformLabels as labelsFor,
  priceBaseMonth,
  timeTreatment,
  compareCollections,
  lastChanges,
  latestMonthlyReading,
  changeCount,
  columnLabel,
  health,
  themeColor,
  seriesFreshness,
  csv,
} from "./model.js";
// Primeiro nível do menu. Uma seção sem nome é um link direto.
const sections = [
  { pages: [["overview", "Visão geral"]] },
  { id: "economy", label: "Economia", pages: [
    ["inflation", "Inflação"],
    ["activity", "Crescimento e atividade"],
    ["labor", "Trabalho e renda"],
    ["external", "Setor externo e câmbio"],
    ["fiscal", "Contas públicas"],
    ["calendar", "Calendário"],
  ] },
  { id: "credit", label: "Crédito", pages: [
    ["credit", "Juros e crédito"],
    ["composition", "Composição do crédito"],
    ["family", "Famílias e inadimplência"],
    ["ifdata", "Instituições financeiras"],
  ] },
  { id: "analysis", label: "Análises", pages: [
    ["comparison", "Comparações"],
    ["explorer", "Explorador de indicadores"],
    ["relations", "Relações e defasagens"],
    ["calculators", "Calculadoras"],
    ["bulletin", "Boletim mensal"],
  ] },
  { id: "about", label: "Sobre", pages: [
    ["quality", "Fontes e qualidade"],
    ["dictionary", "Dicionário e metodologia"],
    ["revisions", "Histórico de revisões"],
  ] },
];
const pages = sections.flatMap(section => section.pages);
const titleOf = page => pages.find(([key]) => key === page)[1];
const pickerUI = {};
// Fica dentro de main e é recolocado a cada renderização.
const metadata = document.getElementById("metadata");
const transformLabels = code => labelsFor(data.labels, code);
const state = readShare(location.hash).state,
  main = document.querySelector("main");
// Último padrão de cada controle de tempo. O link omite o que for igual a ele,
// e o valor avança quando chega uma base nova. Datas escolhidas permanecem.
const defaults = {};
const isTime = key => /(start|end|-reference|-month|-quarter|-date|-baseline)$/.test(key) ||
  ["compare-initial", "compare-final"].includes(key);
function followDefault(key, value) {
  if (state[key] === undefined || state[key] === defaults[key]) state[key] = value;
  defaults[key] = value;
}
function pageHash(page, changes = {}) {
  return shareHash(page, Object.fromEntries(Object.entries({ ...state, ...changes })
    .filter(([key, value]) => defaults[key] === undefined || value !== defaults[key])));
}
let loadFailed = false, data, byCode, series, dates, signature, chartsPromise, qualityDate, releasesDate;
const month = (value) =>
  value ? value.slice(5, 7) + "/" + value.slice(0, 4) : "—";
const localTime = (value) =>
  value
    ? new Date(value).toLocaleString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "Não registrado";
const currentPage = () => readShare(location.hash).page;
function announce(text) {
  document.getElementById("page-status").textContent = text;
}
const note = (text) => el("p", { class: "note" }, text);
const message = (text, kind = "") =>
  el(
    "div",
    { class: "message " + kind, role: kind === "error" ? "alert" : "status" },
    text,
  );
function safeURL(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.href : "#";
  } catch {
    return "#";
  }
}
const link = (text, url) =>
  el(
    "a",
    { href: safeURL(url), target: "_blank", rel: "noopener noreferrer" },
    text,
  );
function save(content, filename, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = el("a", { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function download(label, rows, filename, columns, header) {
  return el(
    "button",
    { type: "button", "data-csv": true, onclick: () => save(csv(rows, columns, state["csv-profile"] || "excel", header), filename) },
    label,
  );
}
const filterRow = (...controls) => el("div", { class: "filters" }, controls);
function details(title, ...children) {
  return el("details", {}, el("summary", {}, title), ...children);
}
function metric(label, value, extra = "") {
  return el(
    "div",
    { class: "kpi" },
    el("div", { class: "label" }, label),
    el("div", { class: "value" }, value),
    el("small", {}, extra),
  );
}
function select(key, label, options, initial) {
  const values = options.map((o) => String(Array.isArray(o) ? o[0] : o));
  if (isTime(key))
    followDefault(key, values.includes(String(initial)) ? String(initial) : values[0]);
  if (!values.includes(String(state[key])))
    state[key] = String(initial ?? values[0]);
  if (!values.includes(String(state[key]))) state[key] = values[0];
  const input = el("select", {
    id: key,
    "aria-label": label,
    onchange: (e) => {
      state[key] = e.target.value;
      // Os downloads consultam este valor no clique. Não reconstruir o painel.
      if (key === "csv-profile") {
        announce("Formato CSV selecionado. " + e.target.selectedOptions[0].text);
        return;
      }
      if (key === "activity-code") delete state["activity-metric"];
      // Não herdar uma segunda média. Links que a solicitam explicitamente são preservados.
      if (key === "explorer-code" && Number(e.target.value) === incomeCommitmentCode &&
          state["explorer-metric"] === "ma3") state["explorer-metric"] = "original";
      // A nova série começa com a transformação recomendada para ela.
      if (key === "relation-x" || key === "relation-y") delete state[key + "m"];
      render();
    },
  });
  for (const option of options) {
    const [value, text] = Array.isArray(option) ? option : [option, option];
    const item = el("option", { value }, text);
    item.selected = String(value) === String(state[key]);
    input.append(item);
  }
  return monthPicker({ input, label, options, el, announce }) || el("label", { for: key }, label, input);
}
function textInput(key, label, initial = "", type = "search") {
  state[key] ??= initial;
  return el(
    "label",
    { for: key },
    label,
    el("input", {
      id: key,
      type,
      value: state[key],
      oninput: (e) => {
        state[key] = e.target.value;
        render();
      },
    }),
  );
}
function periodShortcuts(prefix, available) {
  return el("div", { class: "period-shortcuts", role: "group", "aria-label": "Atalhos de período" },
    periodPresets(available).map(({ key, label, start, end }) => el("button", {
      type: "button", id: prefix + "-range-" + key,
      "aria-pressed": String(state[prefix + "start"] === start && state[prefix + "end"] === end),
      onclick: () => {
        state[prefix + "start"] = start;
        state[prefix + "end"] = end;
        render();
        announce("Período: " + month(start) + " a " + month(end));
      },
    }, label)));
}
function period(key, rows = data.rows) {
  const months = [...new Set(rows.map((r) => r.date))].sort();
  const box = el("div", { class: "filters" });
  for (const [suffix, label, initial] of [
    ["start", "Início do período", months[0]],
    ["end", "Fim do período", months.at(-1)],
  ]) {
    const id = key + suffix;
    // Links antigos podem trazer um dia qualquer. As séries usam o primeiro do mês.
    if (state[id]) state[id] = state[id].slice(0, 7) + "-01";
    followDefault(id, initial);
    // Um mês fora da base continua na lista: o painel explica que não há dados.
    const options = [...new Set([...months, state[id]])].sort().reverse();
    box.append(select(id, label, options.map((date) => [date, month(date)]), initial));
  }
  box.append(periodShortcuts(key, months));
  return box;
}
function filtered(key, rows) {
  return periodRows(rows, state[key + "start"], state[key + "end"]);
}
function indicatorPicker(key, title, options, initial) {
  const available = new Set(options.map(([code]) => String(code)));
  state[key] ??= initial;
  state[key] = state[key].map(String).filter((code) => available.has(code));
  const ui = pickerUI[key] ??= { open: false, search: "" };
  const limit = ["comparison-codes", "inflation-groups"].includes(key) ? 6 : options.length;
  const selected = state[key];
  const wrapper = el("section", { class: "indicator-picker", "data-picker": key });
  const menu = el("details", { class: "picker-menu", ...(ui.open ? { open: true } : {}) });
  const summary = el("summary", { id: key + "-toggle" },
    el("span", {}, title),
    el("span", { class: "picker-count" }, selected.length + (selected.length === 1 ? " selecionado" : " selecionados")),
    el("span", { class: "picker-chevron", "aria-hidden": true }, "⌄"));
  const search = el("input", { type: "search", id: key + "-search", placeholder: "Buscar indicador…", "aria-label": "Buscar indicadores", value: ui.search });
  const list = el("div", { class: "picker-options" });
  const normalize = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const fill = () => {
    ui.search = search.value;
    list.replaceChildren();
    const matching = options.filter(([code, name]) => normalize(`${name} ${code}`).includes(normalize(ui.search)));
    const groups = new Map();
    for (const option of matching) {
      const group = byCode.get(Number(option[0]))?.classification || "Outros indicadores";
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(option);
    }
    for (const [group, items] of groups) {
      const field = el("fieldset", {}, el("legend", {}, group));
      for (const [code, name] of items) {
        const value = String(code), checked = selected.includes(value);
        const input = el("input", { type: "checkbox", id: `${key}-${value}`, value,
          disabled: !checked && selected.length >= limit,
          onchange: (e) => {
            state[key] = e.target.checked ? [...selected, value] : selected.filter((v) => v !== value);
            ui.open = true;
            render();
          } });
        input.checked = checked;
        field.append(el("label", { class: "picker-option", for: `${key}-${value}` }, input, el("span", {}, name)));
      }
      list.append(field);
    }
    if (!matching.length) list.append(note("Nenhum indicador encontrado."));
  };
  search.addEventListener("input", fill);
  fill();
  menu.append(summary, el("div", { class: "picker-panel" }, search, list,
    el("div", { class: "picker-footer" },
      el("small", {}, key === "comparison-codes" ? "Selecione de 2 a 6 indicadores" : "Selecione os indicadores do gráfico"),
      el("button", { type: "button", onclick: () => { menu.open = false; ui.open = false; summary.focus(); } }, "Concluir"))));
  menu.addEventListener("toggle", () => { if (menu.isConnected) ui.open = menu.open; });
  const tags = el("div", { class: "picker-tags", "aria-label": "Indicadores selecionados" });
  for (const [index, value] of selected.entries()) {
    const name = options.find(([code]) => String(code) === value)[1];
    tags.append(el("span", { class: "picker-tag" }, el("span", {}, name),
      el("button", { type: "button", "aria-label": "Remover " + name, onclick: () => {
        state[key] = selected.filter((v) => v !== value);
        render();
        const remaining = document.querySelectorAll(`[data-picker="${key}"] .picker-tag button`);
        (remaining[index] || document.getElementById(key + "-toggle"))?.focus();
        announce("Indicador removido · " + name);
      } }, "×")));
  }
  wrapper.append(menu, tags);
  return wrapper;
}
document.addEventListener("pointerdown", (event) => {
  for (const picker of document.querySelectorAll(".indicator-picker")) {
    if (!picker.contains(event.target)) {
      picker.querySelector("details").open = false;
      pickerUI[picker.dataset.picker].open = false;
    }
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  for (const picker of document.querySelectorAll(".indicator-picker")) {
    const menu = picker.querySelector("details");
    if (menu.open) { menu.open = false; pickerUI[picker.dataset.picker].open = false; menu.querySelector("summary").focus(); }
  }
});
function checks(
  key,
  title,
  options,
  initial = options.map((o) => String(o[0])),
) {
  if (key.startsWith("inflation-") || key === "comparison-codes" || /^credit-(Total|PF|PJ)$/.test(key))
    return indicatorPicker(key, title, options, initial);
  state[key] ??= initial;
  const available = new Set(options.map((o) => String(o[0])));
  state[key] = state[key].filter((v) => available.has(String(v)));
  const box = el("fieldset", {}, el("legend", {}, title)),
    items = el("div", { class: "checks" });
  for (const [value, text, color] of options) {
    const id = `${key}-${value}`,
      checkbox = el("input", {
        type: "checkbox",
        id,
        value,
        onchange: (e) => {
          state[key] = e.target.checked
            ? [...state[key], String(value)]
            : state[key].filter((v) => v !== String(value));
          render();
        },
      });
    checkbox.checked = state[key].includes(String(value));
    items.append(
      el(
        "label",
        { for: id },
        checkbox,
        color ? el("span", { class: "swatch", "aria-hidden": "true", style: `background:${themeColor(color)}` }) : null,
        el("span", {}, text),
      ),
    );
  }
  box.append(items);
  return box;
}
function table(rows, columns, counted = false) {
  columns ??= Object.keys(rows[0] || {}).map((key) => [key, key]);
  if (!rows.length) return message("Nenhum registro corresponde aos filtros.");
  // Valores inteiros na casa dos milhares dispensam os centavos.
  columns = columns.map(([key, label, format]) => {
    const values = format === number ? rows.map(row => row[key]).filter(finite) : [];
    const whole = values.every(Number.isInteger) && values.some(v => Math.abs(v) >= 1000);
    return [key, label, whole ? value => number(value, 0) : format];
  });
  const numericColumns = new Set(
    columns
      .filter(([key, , format]) => format === number || format === decimalText || (key !== "code" && rows.some((row) => finite(row[key]))))
      .map(([key]) => key),
  );
  let ordered = [...rows],
    offset = 0;
  const holder = el("div"),
    wrap = el("div", { class: "table-wrap", tabindex: 0 }),
    grid = el("table"),
    body = el("tbody"),
    head = el("tr");
  const foot = el("div", { class: "actions" }),
    count = el("small");
  let orderKey,
    ascending = true;
  function fill() {
    body.replaceChildren();
    for (const row of ordered.slice(offset, offset + 100)) {
      const tr = el("tr");
      for (const [key, , format] of columns) {
        const value = row[key];
        const content = format
          ? format(value)
          : value == null
            ? "—"
            : typeof value === "object"
              ? JSON.stringify(value)
              : String(value);
        // Datas, números e rótulos curtos ficam inteiros na linha.
        const short = typeof content === "string" && content.length <= 20;
        tr.append(el("td", { class: numericColumns.has(key) ? "numeric" : short ? "short" : "" }, content));
      }
      body.append(tr);
    }
    count.textContent = `${number(offset + 1, 0)}–${number(Math.min(offset + 100, rows.length), 0)} de ${number(rows.length, 0)} registros`;
    previous.disabled = offset === 0;
    next.disabled = offset + 100 >= rows.length;
    wrap.scrollTop = 0;
  }
  for (const [key, label] of columns) {
    head.append(
      el(
        "th",
        { scope: "col", class: numericColumns.has(key) ? "numeric" : "" },
        el(
          "button",
          {
            type: "button",
            "aria-label": "Ordenar por " + label,
            onclick: () => {
              ascending = orderKey === key ? !ascending : true;
              orderKey = key;
              // Os valores do histórico são textos decimais.
              const sortable = value => value === "" ? null : typeof value === "string" && value.trim() && !Number.isNaN(Number(value)) ? Number(value) : value;
              ordered.sort((a, b) => {
                const x = sortable(a[key]),
                  y = sortable(b[key]);
                if (x == null) return 1;
                if (y == null) return -1;
                return (
                  (finite(x) && finite(y)
                    ? x - y
                    : String(x).localeCompare(String(y), "pt-BR", {
                        numeric: true,
                      })) * (ascending ? 1 : -1)
                );
              });
              offset = 0;
              fill();
            },
          },
          label,
        ),
      ),
    );
  }
  const previous = el(
      "button",
      {
        onclick: () => {
          offset = Math.max(0, offset - 100);
          fill();
        },
      },
      "Anterior",
    ),
    next = el(
      "button",
      {
        onclick: () => {
          offset += 100;
          fill();
        },
      },
      "Próxima",
    );
  grid.append(el("thead", {}, head), body);
  wrap.append(grid);
  holder.append(wrap);
  if (counted || rows.length > 100) foot.append(count);
  if (rows.length > 100) foot.append(previous, next);
  if (foot.children.length) holder.append(foot);
  fill();
  return holder;
}
function charts() {
  return (chartsPromise ??= resilient(() => import("./charts.js")).catch(error => { chartsPromise = undefined; throw error; }));
}
// O fim fica em aberto quando a tela vai até o dado mais recente. Assim, o gráfico incorporado avança sozinho.
function openEmbed(box, specs, metricName, dates) {
  const all = specs.flatMap(s => series.get(s.code).map(r => r.date)).sort();
  return showEmbed(box, {
    codes: specs.map(s => s.code), metric: metricName,
    title: embedTitle(specs, transformLabels(specs.length === 1 ? specs[0].code : null)[metricName]),
    start: dates[0] === all[0] ? undefined : dates[0], end: dates.at(-1) === all.at(-1) ? undefined : dates.at(-1),
  });
}
function showEmbed(box, chart) {
  const theme = document.documentElement.dataset.theme;
  return resilient(() => import("./embed-dialog.js")).then(m => m.openEmbedDialog(box, { ...chart, theme }, { el, month })).catch(error => {
    console.error(error);
    if (box.isConnected) box.append(message("Não foi possível abrir esta ferramenta. Confira a conexão.", "error"));
  });
}
function chart(
  parent,
  codes,
  metricName = "original",
  rows = data.rows,
  title,
  customColors,
  meta = {},
) {
  const specs = codes.map((c) => byCode.get(Number(c))).filter(Boolean);
  const units = [
    ...new Set(specs.map((s) => unit(s, metricName, data.manifest))),
  ];
  if (units.length > 2) {
    parent.append(
      message(
        "Selecione indicadores com até duas unidades diferentes ou use gráficos separados.",
      ),
    );
    return;
  }
  const box = el(
      "section",
      { class: "chart-wrap" },
      el("h3", {}, title || specs.map((s) => s.name).join(" · ")),
    ),
    plot = el(
      "div",
      { class: "chart", role: "group", "aria-label": "Gráfico · " + (title || specs.map(s => s.name).join(" · ")) },
      "Carregando gráfico…",
    );
  box.append(plot);
  const selected = specs.map((s, index) => ({
    code: s.code,
    name: s.short_name || s.name,
    unit: unit(s, metricName, data.manifest),
    metric: metricName,
    rows: rows.filter((r) => r.code === s.code),
    color: customColors?.[s.code] || colors[index % colors.length],
  }));
  const chartDates = selected.flatMap((s) => s.rows.map((r) => r.date)).sort();
  for (const s of selected)
    s.methodologyBreak = coversAccountingChange(s.code, s.rows, s.metric);
  const methodologyBreak = selected.some(s => s.methodologyBreak) ? accountingChange : undefined;
  if (methodologyBreak) {
    const id = "accounting-" + codes.join("-");
    plot.setAttribute("aria-describedby", id);
    box.append(el("div", { class: "methodology-break", id, role: "note" },
      el("strong", {}, methodologyBreak.label),
      el("p", {}, "Com as novas regras, parte dos créditos em atraso ficou mais tempo na carteira antes da baixa. Isso pode elevar a taxa de inadimplência mesmo sem novos atrasos. ",
        link("Estudo do Banco Central", methodologyBreak.source))));
  }
  box.append(
    note(
      `Fonte: BCB/SGS ${codes.join(", ")} · ${chartDates.length ? month(chartDates[0]) + "–" + month(chartDates.at(-1)) : "sem período"}`,
    ),
  );
  parent.append(box);
  const embeddable = chartDates.length && specs.every(s => s.allowed_transforms.includes(metricName) || metricName === "base100");
  charts()
    .then((c) => c.drawLines(plot, selected, units, {
      ...meta,
      methodologyBreak,
      recessions: box.classList.contains("overview-chart") ? recessions : undefined,
      title: title || specs.map(s => s.short_name || s.name).join(" · "),
      source: `Fonte: BCB/SGS ${codes.join(", ")} · ${transformLabels(specs.length === 1 ? specs[0].code : null)[metricName]}`,
      period: chartDates.length ? month(chartDates[0]) + "–" + month(chartDates.at(-1)) : "",
      asOf: data.manifest.as_of,
      onEmbed: embeddable ? () => openEmbed(box, specs, metricName, chartDates) : undefined,
    }))
    .catch((error) => {
      console.error(error);
      if (plot.isConnected)
        plot.replaceChildren(
          message(
            "Não foi possível carregar o gráfico. Recarregue a página.",
            "error",
          ),
        );
    });
  return { box, plot };
}
// Nas abas complementares, o código leva os filtros da tela. Datas no valor mais recente ficam de fora e avançam sozinhas.
function panelCharts(page, topic) {
  if (!topic.embed) return charts;
  let count = 0;
  return () => charts().then(c => ({ ...c, drawLines(plot, lines, units, meta) {
    // O gráfico incorporado é achado pela posição. Um gráfico sem incorporação não entra na contagem.
    if (meta.embed === false) return c.drawLines(plot, lines, units, meta);
    const index = count++;
    return c.drawLines(plot, lines, units, { ...meta, onEmbed: () => {
      const shown = readShare(pageHash(page)).state;
      const kept = Object.fromEntries(Object.entries(shown).filter(([key]) =>
        key === page + "-view" || topic.embed.keep?.includes(key) || document.getElementById(key) && !topic.embed.ignore?.includes(key)));
      return showEmbed(plot.closest(".chart-wrap"), { panel: shareHash(page, kept), index, title: meta.title, period: meta.period,
        fixed: Object.keys(kept).some(isTime), years: Number(lines[0].rows.at(-1).date.slice(0, 4)) - Number(lines[0].rows[0].date.slice(0, 4)) });
    } });
  } }));
}
const eventColumns = [
  ["code", "SGS"],
  ["name", "Indicador"],
  ["event_label", "Mudança"],
  ["reference_date", "Referência", month],
  ["old_value", "Valor anterior", decimalText],
  ["new_value", "Valor novo", decimalText],
  ["difference", "Diferença", decimalText],
  ["unit", "Unidade"],
  ["difference_unit", "Unidade da diferença"],
];
function collectionBulletin(parent = main) {
  const b = data.bulletin;
  if (!b) return;
  const box = details("Boletim da coleta");
  box.className = "collection-bulletin";
  box.append(note(`Coleta validada: ${localTime(b.created_at)} · Brasília`));
  for (const text of b.paragraphs) box.append(el("p", {}, text));
  for (const [title, items] of [["Novas referências e variações mensais", b.highlights], ["Revisões históricas", b.revisions]]) {
    box.append(el("h3", {}, title));
    if (!items.length) box.append(note(b.counts === null ? "Comparação ainda indisponível." : "Nenhum registro desta categoria na última comparação."));
    else box.append(el("ul", {}, items.slice(0, 8).map(item => el("li", {}, item.text, " ", link("Fonte", item.source_url)))));
    if (items.length > 8) box.append(note(`Exibidos 8 de ${items.length} registros, em ordem SGS e referência. O JSON contém todos.`));
  }
  box.append(details("Como ler o boletim", b.notes.map(text => note(text))),
    el("div", {class: "actions"},
      el("button", {type: "button", id: "download-bulletin", onclick: () => save(b.markdown, `boletim-${b.snapshot_id}.md`, "text/markdown;charset=utf-8")}, "Baixar boletim · Markdown"),
      el("button", {type: "button", id: "download-bulletin-json", onclick: () => save(JSON.stringify(b, null, 2), `boletim-${b.snapshot_id}.json`, "application/json")}, "Baixar boletim completo · JSON")),
    note(`Coleta: ${b.snapshot_id} · Anterior: ${b.previous_snapshot_id || "não disponível"}`));
  parent.append(box);
}
function indicatorCard(row, linked = true) {
  const id = "indicator-" + row.code;
  const period = row.date
    ? el("time", { datetime: row.asOf || row.end.slice(0, 7), title: row.period }, row.cardPeriod)
    : el("span", {}, row.cardPeriod);
  const trend = row.trend && el("span", {
    class: "monthly-trend " + row.trend.tone,
    title: row.trend.text + " em relação ao mês anterior",
  },
    el("span", { class: "visually-hidden" }, row.trend.value ? row.trend.text + " no mês. " : "No mês. "),
    el("span", { class: "trend-value" },
      el("span", { "aria-hidden": "true" }, row.trend.arrow), " ", row.change));
  return el("article", { class: "kpi", "aria-labelledby": id },
    el("h3", { id, class: "label" },
      linked ? el("a", { href: "#" + row.page, "aria-label": row.cardLabel + " · Abrir " + titleOf(row.page) }, row.cardLabel) : row.cardLabel),
    el("div", { class: "value" }, row.cardValue),
    el("div", { class: "card-reference" }, period, trend,
      row.comparison && el("span", { class: "card-comparison" }, row.comparison)));
}
// Última leitura de cada indicador. O período escolhido vale para os gráficos.
const latestCards = items => el("div", { class: "kpis summary-cards latest-cards" },
  overviewRows(data.rows, data.catalog, data.focus, items).map(row => indicatorCard(row, false)));

function technicalDetails(rows) {
  const panel = details("Detalhes técnicos",
    note("Data-base da coleta: " + data.manifest.as_of.slice(0, 10).split("-").reverse().join("/") +
      ". Cada cartão usa a última referência publicada para o indicador. A diferença entre datas reflete o calendário de cada série."),
    note("As setas comparam as taxas com o mês anterior. Nos demais cartões, o texto traz a base da comparação. Pontos percentuais (p.p.) medem a diferença entre taxas. Passar de 10% para 11% é subir 1 p.p. SGS identifica a série no Banco Central."));
  panel.className = "technical-details";
  for (const row of rows) {
    const info = el("section", { class: "indicator-info", "data-code": row.code },
      el("h3", {}, row.label),
      el("p", {}, panoramaValue(row) + " · " + row.period + (row.gap && !row.asOf ? " · " + row.gap + " que a referência mais recente" : "")),
      el("p", {}, row.description),
      el("a", { href: shareHash("dictionary", { "dictionary-code": String(row.code) }),
        "aria-label": "Ver no Dicionário · " + row.label }, "Ver no Dicionário"));
    if (row.source_url) info.append(" · ", link(row.source + " · SGS " + row.code, row.source_url));
    panel.append(info);
  }
  panel.append(note("As séries estão sujeitas a revisões. Uma medida indisponível na última referência não é substituída por um valor anterior ou por zero."));
  collectionBulletin(panel);
  return panel;
}

// O resumo HTML já permite usar os detalhes enquanto site.json está em trânsito.
function restoreOverviewDetails(previous, active) {
  const panel = main.querySelector(".technical-details");
  if (!panel) return;
  panel.open = previous.open;
  let target;
  for (const selector of [".collection-bulletin", ".collection-bulletin > details"]) {
    const oldSection = previous.querySelector(selector);
    const section = panel.querySelector(selector);
    if (!oldSection || !section) continue;
    section.open = oldSection.open;
    if (active === oldSection.querySelector("summary")) target = section.querySelector("summary");
  }
  if (!previous.contains(active) || active.id) return;
  if (active.matches("a")) {
    const code = active.closest(".indicator-info")?.dataset.code;
    target = [...panel.querySelectorAll("a")].find(link =>
      link.href === active.href && link.closest(".indicator-info")?.dataset.code === code);
  }
  (target || panel.querySelector("summary")).focus({ preventScroll: true });
}

function indicatorHistory(rows) {
  const selector = select("panorama-code", "Indicador", rows.map(r => [r.code, r.label]), defaultOverviewCode);
  const selected = rows.find(r => r.code === Number(state["panorama-code"]));
  const history = el("section", { class: "indicator-history" },
    el("div", { class: "history-toolbar" }, el("h3", {}, "Evolução dos indicadores"), selector.querySelector("select")));
  history.append(contextPanel("overview", selected.code, selected.metric, series.get(selected.code) || []));
  main.append(history);
  // A inadimplência já tem um gráfico próprio com contexto histórico logo abaixo.
  if (selected.code !== 21084) {
    const { box } = chart(history, [selected.code], selected.metric, series.get(selected.code) || [], selected.label);
    box.querySelector("h3").className = "visually-hidden";
  }
}

function overviewChart(parent, code, metricName, title, column) {
  const rows = series.get(code) || [];
  const { box, plot } = chart(parent, [code], metricName, rows, title);
  const reading = latestMonthlyReading(rows, metricName);
  const id = "reading-" + code;
  const summary = el("p", { class: "chart-reading", id });
  if (reading) {
    const { latest, previous } = reading;
    summary.append(el("strong", {}, number(latest[metricName]) + "%"), " em " + month(latest.date));
    if (previous)
      summary.append(`, ante ${number(previous[metricName])}% em ${month(previous.date)}`);
    else summary.append(" · Sem comparação com o mês anterior");
  } else {
    summary.append("Sem valores disponíveis no período.");
  }
  plot.setAttribute("aria-describedby", [id, plot.getAttribute("aria-describedby")].filter(Boolean).join(" "));
  const history = el("details", { class: "chart-history" },
    el("summary", { "aria-label": "Ver histórico em tabela · " + title }, "Ver tabela"));
  // A tabela já está na ordem de foco ao abrir o painel, mesmo sem Plotly.
  const percent = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const grid = el("table", {},
    el("caption", {}, title + " · SGS " + code),
    el("thead", {}, el("tr", {},
      el("th", { scope: "col" }, "Referência"),
      el("th", { scope: "col", class: "numeric" }, column + " (%)"))),
    el("tbody", {}, [...rows].reverse().map(row => el("tr", {},
      el("th", { scope: "row" }, month(row.date)),
      el("td", { class: "numeric" }, finite(row[metricName]) ? percent.format(row[metricName]) : "Sem valor")))));
  history.append(
    el("div", { class: "table-wrap", role: "region", tabindex: 0, "aria-label": "Histórico mensal · " + title }, grid),
    el("a", {
      href: shareHash("explorer", { "explorer-code": String(code), "explorer-metric": metricName }),
      "aria-label": "Abrir no Explorador · " + title,
    }, "Abrir no Explorador"),
  );
  plot.before(el("div", { class: "chart-headline" }, summary, history));
  box.classList.add("overview-chart");
  box.dataset.series = code;
}

function upcomingReleases() {
  const today = brDate(new Date());
  releasesDate = today;
  const items = nextReleases(data, today).slice(0, 6);
  if (!items.length) return null;
  const day = date => date === today ? "hoje" : date.slice(8) + "/" + date.slice(5, 7);
  const panel = details("Próximas divulgações",
    el("ul", { class: "release-list" }, items.map(item => el("li", {},
      el("time", { datetime: item.date }, item.date === today ? "Hoje" : item.date.split("-").reverse().join("/")),
      el("div", {},
        el("a", { href: shareHash(item.page, {}) }, item.name),
        el("p", {}, [item.text, dataText(item, month)].filter(Boolean).join(" · ")))))),
    note("Agendas do Banco Central e do IBGE, sujeitas a mudanças. O site incorpora os números na coleta diária, prevista para as 19h17 de Brasília."),
    el("div", { class: "actions" }, el("a", { href: shareHash("calendar", {}) }, "Ver calendário completo")));
  panel.className = "overview-releases";
  panel.querySelector("summary").append(" ", el("span", { class: "change-count" }, items[0].name + " · " + day(items[0].date)));
  return panel;
}
function calendar() {
  releasesDate = brDate(new Date());
  renderCalendar(main, data, { el, select, state, note, message, download, save, details, month, shareHash, today: releasesDate });
}
function overview() {
  const rows = overviewRows(data.rows, data.catalog, data.focus);
  main.append(el("div", { class: "kpis overview-kpis" }, rows.map(row => indicatorCard(row))));
  main.append(el("p", { class: "overview-tools" }, el("a", { href: shareHash("calculators", {}) }, "Calculadoras"), " ",
    el("a", { href: shareHash("bulletin", {}) }, "Boletim mensal em PDF")));
  const changed = lastChanges(data.history, data.history_meta),
    box = details("O que mudou na última atualização");
  box.className = "overview-changes";
  box.querySelector("summary").append(" ", el("span", { class: "change-count" }, changeCount(changed)));
  if (!changed)
    box.append(
      message("Esta base ainda não tem comparação com uma coleta anterior."),
    );
  else {
    box.append(note(`${localTime(changed.detected_at)} · Brasília`));
    const metrics = el("div", { class: "kpis" });
    for (const [key, label] of Object.entries(eventLabels))
      metrics.append(metric(label, changed.counts[key]));
    box.append(metrics);
    if (changed.events.length) {
      box.append(
        table(
          changed.events.map((e) => ({
            ...e,
            event_label: eventLabels[e.event_type],
          })),
          eventColumns,
        ),
        download(
          "Baixar mudanças da última coleta · CSV",
          changed.events,
          `mudancas-${changed.snapshot_id}.csv`,
        ),
      );
    } else
      box.append(
        message(
          "Nenhuma mudança nos valores originais em relação à coleta anterior.",
        ),
      );
    box.append(
      note(
        "Contagens de observações (série × mês). A data de detecção não é a data oficial de divulgação.",
      ),
    );
  }
  const updates = el("section", { class: "overview-updates", "aria-label": "Última atualização" }, box);
  updates.append(...[upcomingReleases(), technicalDetails(rows)].filter(Boolean));
  main.append(updates);
  indicatorHistory(rows);
  const grid = el("div", { class: "grid2" });
  const legend = el("div", { class: "cycle-key" },
    el("span", {}, el("span", { class: "cycle-swatch", "aria-hidden": "true" }),
      "Recessões · abr/2014 a dez/2016 e jan a jun/2020 · ", link("CODACE/FGV", cycleSource)));
  main.append(legend, grid);
  const creditCharts = [
    [20539, "real_yoy_pct", "Saldo de crédito · variação real em 12 meses", "Variação real em 12 meses"],
    [21084, "original", "Inadimplência · pessoas físicas", "Inadimplência PF"],
  ];
  if (state["panorama-code"] === "21084") creditCharts.reverse();
  for (const args of creditCharts) overviewChart(grid, ...args);
  if (grid.querySelector(".methodology-break"))
    legend.append(el("span", { class: "accounting-key" }, "Inadimplência · " + accountingChange.label));
  main.append(el("div", { class: "actions summary-download" },
    download("Baixar resumo · CSV", overviewRows(data.rows, data.catalog).map(r => ({
      code: r.code, indicator: r.label, reference: r.date, reference_period: r.period,
      value: r.value, unit: r.unit, measure: r.metric, description: r.description,
      source: r.source, source_url: r.source_url, snapshot_id: data.manifest.snapshot_id,
    })), "visao-geral.csv"),
    note("No arquivo, a meta Selic é a do fim do último mês concluído.")));
}
function credit() {
  if (state["credit-view"] === "focus-actual")
    return renderFocusActual(main, data, {
      el, state, select, periodShortcuts, note, message, month, number, details, charts, table, download, link,
    });
  if (state["credit-view"] === "focus") {
    renderFocus(main, data.focus, {
      pageHash, el, state, select, periodShortcuts, note, message, month, number, details, charts, table, download, link,
    });
    return;
  }
  if (state["credit-view"] === "concessions") {
    renderConcessions(main, data, {
      pageHash, el, state, select, periodShortcuts, note, message, month, number, details, charts, table, download, link,
    });
    return;
  }
  const range = period("credit");
  main.append(
    latestCards(creditIndicators),
    ...(data.extensions?.credit_detail ? [el("p", { class: "note" }, el("a", {
      href: shareHash("composition", { "composition-view": "detail" }),
    }, "Juros por modalidade"), ": cartão, consignado, veículos, capital de giro e outras.")] : []),
    ...(data.extensions?.bank_rates ? [el("p", { class: "note" }, el("a", {
      href: shareHash("ifdata", { "ifdata-view": "rates" }),
    }, "Juros por banco"), ": quem cobra mais e quem cobra menos em cada tipo de empréstimo.")] : []),
    ...(data.extensions?.credit_states ? [el("p", { class: "note" }, el("a", {
      href: shareHash("composition", { "composition-view": "states" }),
    }, "Crédito por estado"), ": quanto cada estado deve e qual a inadimplência.")] : []),
    el(
      "div",
      { class: "filters" },
      select("segment", "Segmento", ["Total", "PF", "PJ"], "Total"),
      select(
        "credit-view",
        "Visualização",
        [
          ["separate", "Gráficos separados"],
          ["combined", "Comparar no mesmo gráfico"],
        ],
        "separate",
      ),
      [...range.children],
    ),
  );
  const available = data.catalog.filter(
    (s) =>
      s.segment === state.segment &&
      ["Juros", "Spread", "Estoque", "Concessões", "Crédito/PIB", "Custo do crédito"].includes(s.classification),
  );
  const palette = Object.fromEntries(
      available.map((s, i) => [s.code, colors[i % colors.length]]),
    ),
    key = "credit-" + state.segment;
  main.append(
    checks(
      key,
      "Indicadores",
      available.map((s) => [s.code, s.name]),
      available.slice(0, 3).map((s) => String(s.code)),
    ),
  );
  const rows = filtered("credit", data.rows),
    selected = state[key].map(Number);
  if (!rows.length) {
    main.append(
      message("Não há observações no intervalo selecionado. Amplie o período."),
    );
    return;
  }
  if (!selected.length)
    main.append(
      message("Selecione ao menos um indicador para exibir os gráficos."),
    );
  else if (state["credit-view"] === "combined") {
    chart(main, selected, "original", rows, "Juros e crédito", palette);
    main.append(
      note(
        "Valores originais, sem normalização. Eixos com escalas independentes: cruzamentos e inclinações entre unidades diferentes não indicam igualdade. Clique na legenda para ocultar ou reexibir uma série.",
      ),
    );
  } else
    for (const code of selected)
      chart(main, [code], "original", rows);
  // A meta Selic é diária e muda por decisão do Copom. As demais taxas são mensais.
  const monthly = available.filter(s => s.frequency === "M" && ["Juros", "Spread", "Custo do crédito"].includes(s.classification));
  const end = rows.reduce((max, r) => r.date > max ? r.date : max, "");
  const known = monthly.map(s => ({ s, last: (series.get(s.code) || []).findLast(r => finite(r.original) && r.date <= end)?.date })).filter(x => x.last);
  const recent = known.map(x => x.last).sort().at(-1), late = known.filter(x => x.last < recent);
  if (recent) main.append(averagesTable({ el, note, table, number }, known.map(({ s, last }) => ({ name: s.name.replaceAll(" - ", " · ") + " (" + s.unit + ")", values: lastMonths(series.get(s.code), last), yearly: s.unit === "% a.a." })),
    { period: month(recent), first: "Taxa", text: late.map(x => (x.s.short_name || x.s.name) + ": até " + month(x.last) + ". ").join("") + "Os juros são somados pela taxa mensal e devolvidos ao ano." }));
  if (state.segment === "Total")
    main.append(note("Crédito/PIB relaciona o saldo do SFN ao PIB nominal acumulado em 12 meses. O ICC mede o custo da carteira ativa, incluindo contratos anteriores; juros de novas concessões medem os contratos do período."));
  main.append(
    note(
      "Modalidades PF com recursos livres podem ser comparadas em % a.a.; garantias, prazos e composição diferem. Agregados não devem ser somados às modalidades.",
    ),
  );
}
function composition() {
  const segmentSelect = select("composition-segment", "Segmento", [["PF", "Pessoas físicas"], ["PJ", "Pessoas jurídicas"]], "PF");
  const segment = state["composition-segment"], specs = data.catalog.filter(s => s.credit_composition && s.segment === segment);
  if (!specs.length) { main.append(filterRow(segmentSelect), message("Modalidades ainda indisponíveis nesta coleta. Aguarde a atualização dos dados.")); return; }
  const all = compositionRows(data.rows, data.catalog, segment);
  const filters = filterRow(segmentSelect, [...period("composition", all).children]);
  main.append(filters);
  const rows = filtered("composition", all);
  if (!rows.length) { main.append(message("Não há observações no intervalo selecionado.")); return; }
  const months = [...new Set(rows.map(r => r.date))].sort().reverse();
  const complete = months.find(d => rows.filter(r => r.date === d).every(r => finite(r.original) && finite(r.share)));
  filters.append(select("composition-month", "Referência da composição", months.map(d => [d,month(d)]), complete || months[0]),
    select("composition-metric", "Medida do histórico", [["original","Saldo (R$ milhões)"],["share","Participação no total do segmento (%)"]], "original"));
  const reference = state["composition-month"], current = rows.filter(r => r.date === reference);
  const valid = current.length === specs.length && current.every(r => finite(r.original) && finite(r.share));
  const covered = valid ? 100 * current.reduce((sum, r) => sum + r.original, 0) / current[0].total : null;
  main.append(el("div", {class:"kpis composition-kpis"},
    metric("Saldo total " + segment, readable(current[0]?.total, "R$ milhões"), month(reference)),
    metric("Cobertura", covered === null ? "—" : amount(covered, "%", 1), "do crédito " + segment)));
  if (!valid) main.append(message("Há valores ou participações indisponíveis nesta referência. Ausências não são tratadas como zero; percentuais exigem total positivo e saldo compatível."));
  const key = "composition-" + segment, labels = specs.map((s,i)=>[s.code,s.modality,colors[i%colors.length]]);
  // Uma linha só usa sempre a primeira cor, sem amostra ao lado do nome.
  const single = (state[key] ?? labels).length === 1;
  main.append(checks(key, "Modalidades no histórico", labels.map(([code, name, color]) => [code, name, single ? null : color]), specs.map(s => String(s.code))));
  const selected = state[key].map(Number), measure = state["composition-metric"], units = [measure === "share" ? "% do total " + segment : "R$ milhões"];
  if (selected.length) {
    const box = el("section",{class:"chart-wrap"},el("h3",{},"Evolução das modalidades · " + segment)), plot = el("div",{class:"chart","aria-label":"Evolução das modalidades"});
    box.append(plot,note("Fonte: BCB/SGS · Saldos de fim de mês, em valores nominais")); main.append(box);
    charts().then(c=>c.drawLines(plot,specs.filter(s=>selected.includes(s.code)).map(s=>({name:s.modality,metric:measure,unit:units[0],rows:rows.filter(r=>r.code===s.code),color:selected.length === 1 ? colors[0] : colors[specs.indexOf(s)%colors.length]})),units,{title:"Evolução das modalidades · "+segment,source:"Fonte: BCB/SGS · "+specs.filter(s=>selected.includes(s.code)).map(s=>s.code).join(", "),period:month(rows[0].date)+"–"+month(rows.at(-1).date),asOf:data.manifest.as_of})).catch(()=>{if(plot.isConnected) plot.textContent="Não foi possível carregar o gráfico.";});
  } else main.append(message("Selecione uma modalidade para exibir o histórico."));
  main.append(el("h3", {}, "Composição em " + month(reference)),
    table(current, [["modality","Modalidade"],["resources","Recursos"],["original","Saldo (R$ milhões)",number],["share","% do total " + segment,number]]));
  const exported = rows.map(r=>({...r,unit:"R$ milhões",snapshot_id:data.manifest.snapshot_id}));
  main.append(download("Baixar modalidades · CSV",exported,"composicao-credito-"+segment+".csv"));
  main.append(note("As participações usam o total de crédito " + segment + " do mesmo mês, com recursos livres e direcionados. As modalidades não esgotam a carteira e não precisam somar 100%."));
  main.append(details("Fontes das modalidades",...specs.map(s=>el("p",{},el("a",{href:safeURL(s.source_url),target:"_blank",rel:"noopener noreferrer"},s.modality + " · SGS " + s.code)))));
}
const quarter = d => d ? `${Math.floor((Number(d.slice(5,7))-1)/3)+1}º tri/${d.slice(0,4)}` : "—";
function activity() {
  const specs = data.catalog.filter(s => s.activity_group), codes = specs.map(s => s.code);
  const all = data.rows.filter(r => codes.includes(r.code));
  if (!all.length) { main.append(message("Crescimento e atividade ainda indisponível nesta coleta.")); return; }
  main.append(period("activity",all));
  const rows = filtered("activity",all);
  if (!rows.length) { main.append(message("Não há observações no intervalo selecionado.")); return; }
  const cards = el("div",{class:"kpis external-kpis activity-kpis"});
  for (const [code,m,label] of [[22109,"qoq_pct","PIB · trimestre anterior"],[22099,"yoy_pct","PIB · mesmo trimestre do ano anterior"],[24364,"mom_pct","IBC-Br · mês anterior"],[24363,"yoy_pct","IBC-Br · mesmo mês do ano anterior"],[21859,"yoy_pct","Indústria · mesmo mês do ano anterior"],[1455,"yoy_pct","Varejo · mesmo mês do ano anterior"],[23982,"yoy_pct","Serviços · mesmo mês do ano anterior"]]) {
    const s = byCode.get(code);
    const r = rows.filter(row => row.code === code && finite(row.original)).at(-1);
    const reference = r
      ? `${s.frequency === "Q" ? quarter(r.date) : month(r.date)} · ${s.seasonally_adjusted ? "Com ajuste sazonal" : "Sem ajuste sazonal"}`
      : series.get(code)?.some(row => finite(row.original))
        ? "Sem referência no período"
        : "Série indisponível na base publicada";
    cards.append(metric(label, r && finite(r[m]) ? amount(r[m], "%") : "—", reference));
  }
  main.append(cards);
  const controls=el("div",{class:"filters labor-filters"});
  controls.append(select("activity-code","Indicador do histórico",specs.map(s=>[s.code,s.short_name||s.name]),22109));
  const code=Number(state["activity-code"]), spec=byCode.get(code);
  controls.append(select("activity-metric","Medida do histórico",spec.allowed_transforms.filter(m=>m!=="base100").map(m=>[m,data.labels[m]]),spec.seasonally_adjusted ? (spec.frequency==="Q" ? "qoq_pct" : "mom_pct") : "yoy_pct"));
  main.append(controls);
  chart(main,[code],state["activity-metric"],rows,`${spec.short_name||spec.name} · ${spec.frequency==="Q" ? "Trimestral" : "Mensal"}`);
  main.append(note(spec.description));
  if (spec.frequency==="Q") main.append(note("As datas do gráfico marcam o início de cada trimestre."));
  const componentSpecs=specs.filter(s=>s.activity_group==="Componentes do PIB");
  const quarters=[...new Set(rows.filter(r=>componentSpecs.some(s=>s.code===r.code)).map(r=>r.date))].sort().reverse();
  if (quarters.length) {
    main.append(el("h3",{},"Componentes do PIB"),filterRow(select("activity-quarter","Trimestre dos componentes",quarters.map(d=>[d,quarter(d)]),quarters[0])));
    const summary=componentSpecs.map(s=>{const r=rows.find(r=>r.code===s.code && r.date===state["activity-quarter"]); return {name:s.short_name,value:r?.original??null,yoy:r?.yoy_pct??null};});
    main.append(table(summary,[["name","Componente"],["value","Índice de volume",number],["yoy","Mesmo trimestre do ano anterior (%)",number]]),note("Componentes sem ajuste sazonal. Índices encadeados não são participações nem contribuições ao crescimento; não devem ser somados. Exportações e importações do PIB incluem bens e serviços e diferem dos valores em dólares do módulo externo."));
  }
  const exported=rows.map(r=>{const s=byCode.get(r.code);return {date:r.date,reference_period:s.frequency==="Q"?quarter(r.date):month(r.date),code:r.code,indicator:s.short_name||s.name,frequency:s.frequency,seasonally_adjusted:!!s.seasonally_adjusted,original:r.original,unit:s.unit,ma3:r.ma3??null,qoq_pct:r.qoq_pct??null,mom_pct:r.mom_pct??null,yoy_pct:r.yoy_pct??null,source:s.source,source_url:s.source_url,snapshot_id:data.manifest.snapshot_id};});
  const measure = state["activity-metric"];
  const columns = [["reference_period", "Referência"], ["original", "Índice", number]];
  if (measure !== "original") columns.push([measure, data.labels[measure], number]);
  main.append(details("Ver histórico em tabela", table(exported.filter(r => r.code === code), columns)));
  main.append(download("Baixar crescimento e atividade · CSV",exported,"crescimento-atividade.csv"));
  main.append(details("Fontes e metodologia · crescimento e atividade",
    note("O PIB é do IBGE. O IBC-Br é um indicador do Banco Central e não substitui o PIB. Os índices medem volume, não valores em reais, por isso dispensam a correção pelo IPCA."),
    note("A comparação com o período anterior usa a série com ajuste sazonal. A comparação anual usa a série sem ajuste. As variações são calculadas antes do filtro, sem preencher períodos ausentes."),...specs.map(s=>el("p",{},link(`${s.short_name||s.name} · SGS ${s.code}`,s.source_url)))));
}


function fiscal() {
  if (state["fiscal-view"] === "tesouro") {
    renderTreasury(main, data.treasury, {
      pageHash, el, state, select, periodShortcuts, note, message, number, month, link, charts, table, download, details,
    });
    return;
  }
  const specs = data.catalog.filter(s => s.classification === "Contas públicas");
  const codes = specs.map(s => s.code), all = data.rows.filter(r => codes.includes(r.code));
  if (!all.length) { main.append(message("Contas públicas ainda indisponíveis nesta coleta. Aguarde a atualização dos dados.")); return; }
  const filters = filterRow([...period("fiscal", all).children]);
  main.append(filters);
  const rows = filtered("fiscal", all);
  if (!rows.length) { main.append(message("Não há observações no intervalo selecionado.")); return; }
  const months = [...new Set(rows.map(r => r.date))].sort().reverse();
  filters.append(select("fiscal-reference", "Referência do resumo", months.map(d => [d, month(d)]), months[0]));
  const ref = state["fiscal-reference"];
  for (const [basis, title, className] of [["stock", "Dívidas · estoque na referência", "grid2"], ["flow12", "Resultados e juros · acumulados em 12 meses", "external-kpis"]]) {
    main.append(el("h3", { class: "group-title" }, title));
    const cards = el("div", {class:"kpis fiscal-kpis " + className});
    for (const s of specs.filter(s => s.fiscal_basis === basis)) {
      const r = rows.find(r => r.code === s.code && r.date === ref);
      const valid = finite(r?.original);
      const sign = valid && [5793,5727].includes(s.code) ? (r.original > 0 ? " · Déficit" : r.original < 0 ? " · Superávit" : " · Equilíbrio") : "";
      cards.append(metric(s.short_name, valid ? amount(r.original, "% do PIB") : "—", month(ref) + " · " + s.segment + sign + (valid ? "" : " · Indisponível nesta referência")));
    }
    main.append(cards);
  }
  main.append(note("Nos resultados primário e nominal, positivo indica déficit e negativo indica superávit."));
  const controls = el("div", {class:"filters labor-filters"});
  controls.append(select("fiscal-code", "Indicador do histórico", specs.map(s => [s.code, s.short_name]), 13762));
  const code = Number(state["fiscal-code"]), spec = byCode.get(code);
  controls.append(select("fiscal-metric", "Medida do histórico", spec.allowed_transforms.map(m => [m, m === "original" ? "Nível (% do PIB)" : data.labels[m]]), "original"));
  main.append(controls);
  const measure = state["fiscal-metric"];
  chart(main, [code], measure, rows, spec.short_name + " · " + (measure === "original" ? "% do PIB" : "Variação em p.p. do PIB"));
  main.append(note(spec.description), note("Diferenças em pontos percentuais comparam o nível com o mês anterior ou com 12 meses antes. As janelas de 12 meses se sobrepõem; não são resultados isolados de cada mês."));
  main.append(details("Ver histórico em tabela", table(rows.filter(r => r.code === code), [["date","Referência",month],[measure,measure === "original" ? "% do PIB" : "p.p. do PIB",number]])));
  const exported = rows.map(r => {
    const s = byCode.get(r.code);
    return {date:r.date,code:r.code,indicator:s.short_name,value:r.original,unit:"% do PIB",reference_basis:s.fiscal_basis === "stock" ? "Estoque na referência" : "Fluxo acumulado em 12 meses",scope:s.segment,monthly_change_pp:r.diff_pp ?? null,annual_change_pp:r.diff12_pp ?? null,change_unit:"p.p. do PIB",sign_convention:[5793,5727].includes(s.code) ? "Positivo: déficit; negativo: superávit" : "Valor original BCB",source:s.source,source_url:s.source_url,snapshot_id:data.manifest.snapshot_id};
  });
  main.append(download("Baixar contas públicas · CSV", exported, "contas-publicas.csv"),
    details("Fontes e metodologia · contas públicas", note("DBGG e DLSP têm abrangências diferentes. Sua diferença não representa diretamente os ativos públicos. Juros em % do PIB não são uma taxa de juros em % ao ano. Os sinais do BCB são preservados e o traço indica ausência de dado, não zero."), note("Histórico oficial atualizado integralmente para incorporar revisões. Resultado primário pelo critério de caixa e juros por competência. Resultado nominal inclui primário e juros. A aba de receitas e despesas usa o recorte do Governo Central do Tesouro Nacional."), ...specs.map(s => el("p",{},link(s.short_name + " · SGS " + s.code,s.source_url))), link("Manual de Estatísticas Fiscais do BCB","https://www.bcb.gov.br/content/estatisticas/Documents/notas_metodologicas/estatisticas-fiscais/estatisticasfiscais.pdf")));
}

function external() {
  const specs = data.catalog.filter(s => s.classification === "Setor externo e câmbio");
  const codes = specs.map(s => s.code), all = data.rows.filter(r => codes.includes(r.code));
  if (!all.length) { main.append(message("Setor externo e câmbio ainda indisponível nesta coleta. Aguarde a atualização dos dados.")); return; }
  const filters = filterRow([...period("external", all).children]);
  main.append(filters);
  const rows = filtered("external", all);
  if (!rows.length) { main.append(message("Não há observações no intervalo selecionado.")); return; }
  const months = [...new Set(rows.map(r => r.date))].sort().reverse();
  filters.append(select("external-reference", "Referência do resumo", months.map(d => [d, month(d)]), months[0]));
  const ref = state["external-reference"], cards = el("div", {class:"kpis external-kpis"});
  for (const s of specs) {
    const r = rows.find(r => r.code === s.code && r.date === ref);
    cards.append(metric(s.short_name || s.name, finite(r?.original) ? readable(r.original, s.unit) : "—", `${month(ref)} · ${s.code === 3698 ? "Média do mês" : s.measure_type === "stock" ? "Fim do mês" : "Fluxo do mês"}${finite(r?.original) ? "" : " · Indisponível nesta referência"}`));
  }
  main.append(cards);
  const controls = el("div", {class:"filters labor-filters"});
  controls.append(select("external-code", "Indicador do histórico", specs.map(s => [s.code,s.short_name || s.name]), 3698));
  const code = Number(state["external-code"]), spec = byCode.get(code);
  controls.append(select("external-metric", "Medida do histórico", spec.allowed_transforms.filter(m => m !== "base100").map(m => [m, m === "original" ? `Valor (${spec.unit})` : data.labels[m]]), "original"));
  main.append(controls);
  const measure = state["external-metric"];
  chart(main, [code], measure, rows, `${spec.short_name || spec.name} · ${data.labels[measure]}`);
  main.append(note(spec.description), note("Acumulados somam apenas fluxos: exigem todos os meses desde janeiro ou os 12 meses consecutivos. São calculados antes do filtro. Saldos negativos indicam déficit. A alta do dólar em R$/US$ indica desvalorização do real."));
  // Reservas são um saldo de fim de mês. A média vale para o dólar e para os fluxos.
  const flows = specs.filter(s => s.measure_type !== "stock"), billions = s => s.unit === "US$ milhões";
  main.append(averagesTable({ el, note, table, number }, flows.map(s => ({ name: (s.short_name || s.name).replace(" — média mensal", "") + (billions(s) ? " (US$ bi)" : " (R$)"),
    values: lastMonths(series.get(s.code) || [], ref).map(v => finite(v) && billions(s) ? v / 1000 : v) })),
    { period: month(ref), first: "Indicador", text: "No comércio e nas transações correntes, é o valor médio por mês." }));
  const exported = rows.map(r => {
    const s = byCode.get(r.code);
    return {date:r.date, code:r.code, indicator:s.short_name || s.name, value:r.original, unit:s.unit, year_to_date:r.sum_ytd ?? null, trailing_12_months:r.sum12 ?? null, monthly_change_pct:r.mom_pct ?? null, annual_change_pct:r.yoy_pct ?? null, source:s.source, source_url:s.source_url, snapshot_id:data.manifest.snapshot_id};
  });
  main.append(details("Ver histórico em tabela", table(rows.filter(r => r.code === code), [["date","Referência",month],[measure,`${data.labels[measure]} (${unit(spec,measure)})`,number]])));
  main.append(download("Baixar setor externo e câmbio · CSV", exported, "setor-externo-cambio.csv"));
  main.append(details("Fontes e metodologia · setor externo", note("Comércio de bens e transações correntes seguem o balanço de pagamentos (BPM6), com ajustes em relação ao Comex Stat/MDIC."), note("Valores em dólares correntes, sem deflação pelo IPCA. Reservas não medem apenas compras e vendas de moeda: seus valores também variam com preços dos ativos e taxas de câmbio. Câmbio mensal não representa cotação em tempo real. O histórico é atualizado integralmente para incorporar revisões."), ...specs.map(s => el("p", {}, link(`${s.short_name || s.name} · SGS ${s.code}`, s.source_url)))));
}

function regionalLabor(view) {
  const series = data.regional_labor || [];
  const brazil = series.find(row => row.level === "N1");
  main.append(el("h2", {}, "Desocupação por estado e região"));
  if (!brazil) { main.append(filterRow(view), message("Dados regionais indisponíveis nesta coleta.")); return; }
  const periods = Object.keys(brazil.rates).sort().reverse();
  const quarter = q => q.slice(-1) + "º trimestre de " + q.slice(0, 4);
  const controls = el("div", {class: "filters labor-filters"});
  controls.append(view, select("regional-quarter", "Trimestre de referência", periods.map(q => [q, quarter(q)]), periods[0]),
    select("regional-level", "Recorte territorial", [["N2", "Grandes regiões"], ["N3", "Unidades da Federação"]], "N2"));
  const q = state["regional-quarter"], level = state["regional-level"], national = brazil.rates[q];
  const source = "https://sidra.ibge.gov.br/tabela/4099";
  const rows = series.filter(row => row.level === level).map(row => ({
    localidade: row.name, trimestre: quarter(q), taxa: row.rates[q], brasil: national,
    diferenca_pp: Number((row.rates[q] - national).toFixed(1)), fonte: source,
  })).sort((a, b) => b.taxa - a.taxa || a.localidade.localeCompare(b.localidade, "pt-BR"));
  main.append(controls, note("Brasil: " + number(national) + "% no " + quarter(q) + ". Percentual da força de trabalho de 14 anos ou mais. Cada comparação usa o mesmo trimestre civil."),
    table(rows, [["localidade", "Localidade"], ["taxa", "Desocupação (%)", number], ["diferenca_pp", "Diferença para o Brasil (p.p.)", number]]),
    download("Baixar comparação territorial · CSV", rows, "desocupacao-regional.csv"),
    link("Fonte: IBGE · PNAD Contínua trimestral · tabela 4099", source));
}

function annualChange(row, spec) {
  const rate = spec.measure_type === "rate", change = rate ? row.diff12_pp : row.yoy_pct;
  return !finite(change) ? "Sem comparação anual"
    : (Number(change.toFixed(rate ? 1 : 2)) > 0 ? "+" : "") + number(change, rate ? 1 : 2) + (rate ? " p.p." : "%") + " em um ano";
}

function labor() {
  const view = select("labor-view", "Visão do trabalho e renda", [["national", "Indicadores nacionais"], ["regional", "Desocupação por estado e região"]], "national");
  if (state["labor-view"] === "regional") { regionalLabor(view); return; }
  const specs = data.catalog.filter(s => s.classification === "Trabalho e renda");
  const codes = specs.map(s => s.code), all = data.rows.filter(r => codes.includes(r.code));
  const filters = filterRow(view);
  main.append(filters);
  if (!all.length) {
    main.append(message("Trabalho e renda ainda indisponível nesta coleta. Aguarde a atualização dos dados."));
    return;
  }
  filters.append(...period("labor", all).children);
  const rows = filtered("labor", all);
  if (!rows.length) { main.append(message("Não há observações no intervalo selecionado.")); return; }
  const months = [...new Set(rows.map(r => r.date))].sort().reverse();
  filters.append(select("labor-reference", "Trimestre móvel do resumo", months.map(d => [d, laborPeriod(d)]), months[0]));
  const ref = state["labor-reference"], cards = el("div", {class:"kpis labor-kpis"});
  for (const spec of specs) {
    const r = rows.find(r => r.code === spec.code && r.date === ref);
    cards.append(metric(spec.short_name || spec.name, finite(r?.original) ? readable(r.original, spec.unit) : "—",
      laborPeriod(ref) + " · " + (finite(r?.original) ? annualChange(r, spec) : "Indisponível nesta referência")));
  }
  main.append(cards);
  const lastIncome = all.filter(r => r.code === 24382 && finite(r.original)).map(r => r.date).sort().at(-1);
  const incomeBase = lastIncome ? monthDate(monthNumber(lastIncome) - 1).slice(0,7) : null;
  const exported = laborExport(rows, specs, data.manifest, incomeBase);
  const controls = el("div", {class:"filters labor-filters"});
  controls.append(select("labor-code", "Indicador do histórico", specs.map(s => [s.code,s.short_name || s.name]), 24369));
  const code = Number(state["labor-code"]), spec = byCode.get(code), annual = spec.measure_type === "rate" ? "diff12_pp" : "yoy_pct";
  controls.append(select("labor-metric", "Medida do histórico", [["original",`Valor (${spec.unit})`],[annual,`Mesmo trimestre do ano anterior (${annual === "diff12_pp" ? "p.p." : "%"})`]], "original"));
  main.append(controls);
  chart(main, [code], state["labor-metric"], rows, `${spec.short_name || spec.name} · trimestres móveis`);
  main.append(note("Cada ponto é um trimestre móvel: os três meses terminados no mês indicado, sem ajuste sazonal. Referências consecutivas compartilham dois meses de pesquisa."));
  main.append(details("Ver histórico em tabela", table(exported.filter(r => r.code === code), [["reference_period","Trimestre móvel"],["indicator","Indicador"],["value","Valor",number],["unit","Unidade"],["change12","Variação em 12 meses",number],["change_unit","Unidade da variação"]])));
  main.append(download("Baixar trabalho e renda · CSV", exported, "trabalho-renda.csv"));
  main.append(note(`Rendimento já corrigido pela fonte; base de preços: ${incomeBase ? incomeBase.slice(5,7)+"/"+incomeBase.slice(0,4) : "indisponível"} (mês central do trimestre mais recente).`));
  main.append(details("Fontes e metodologia · trabalho e renda", note("IBGE / PNAD Contínua, distribuído pelo BCB/SGS. Os cartões comparam com o mesmo trimestre móvel do ano anterior, em pontos percentuais para a taxa e em % para pessoas e rendimento."), note("Estimativas amostrais para pessoas de 14 anos ou mais. Diferenças numéricas não implicam significância estatística. Rendimento habitual do trabalho principal conforme metadados SGS; não é renda domiciliar per capita nem salário mínimo. Não aplicamos nova deflação ao rendimento real."), specs.map(s => el("p", {}, link(`${s.short_name || s.name} · SGS ${s.code}`, s.source_url)))));
}

// Regime de meta contínua. Antes de 01/2025 valiam metas por ano-calendário.
function targetReading(rows, { start, low, high, source }) {
  const latest = rows.findLast(r => r.code === 433 && r.date >= start && finite(r.inflation12));
  if (!latest) return null;
  const value = Number(latest.inflation12.toFixed(2));
  const position = value > high ? "acima do limite de tolerância"
    : value < low ? "abaixo do limite de tolerância" : "dentro do intervalo de tolerância";
  return el("p", { class: "note target-reading" },
    el("strong", {}, `IPCA em 12 meses: ${number(value)}% em ${month(latest.date)}, ${position}.`),
    " A meta contínua, em vigor desde 01/2025, é de 3%, com intervalo de 1,5% a 4,5% (faixa azul). ", link("Meta de inflação no Banco Central", source));
}

function correction() {
  renderCalculator(main, data, { el, state, series, select, textInput, metric, month, number, note, message, details, charts, table, download, link });
}
function inflation() {
  if (state["inflation-view"] === "calculator") return correction();
  const view = select("inflation-view", "Visão da inflação", [["general", "Índices e grupos nacionais"], ["detail", "Regiões e subitens · IBGE"]], "general");
  if (state["inflation-view"] === "detail") {
    renderInflationDetail(main, {view, el, select, state, note, message, table, number, month, download, charts}, data.inflation_files);
    return;
  }
  const specs = data.catalog.filter(s => s.classification === "Inflação"),
    general = specs.filter(s => s.inflation_group !== "Grupos do IPCA"),
    groups = specs.filter(s => s.inflation_group === "Grupos do IPCA"),
    allRows = data.rows.filter(r => specs.some(s => s.code === r.code));
  const filters = filterRow(view);
  main.append(filters);
  if (!allRows.length) { main.append(message("Inflação indisponível nesta coleta.")); return; }
  filters.append(...period("inflation", allRows).children);
  const rows = filtered("inflation", allRows);
  const metrics = ["original", "inflation_ytd", "inflation12"].filter(m => general.some(s => s.allowed_transforms.includes(m)));
  filters.append(select("inflation-metric", "Medida", metrics.map(m => [m, m === "original" ? "Variação mensal (%)" : data.labels[m]]), "inflation12"));
  if (!rows.length) { main.append(message("Não há observações no intervalo selecionado.")); return; }
  const measure = state["inflation-metric"], cards = el("div", {class: "kpis inflation-kpis"});
  for (const spec of general) {
    const latest = rows.filter(r => r.code === spec.code && finite(r.original)).at(-1);
    cards.append(metric(spec.short_name || spec.name, latest ? amount(latest[measure], "%") : "—", latest ? `${month(latest.date)} · ${measure === "original" ? "No mês" : measure === "inflation_ytd" ? "No ano" : "Em 12 meses"}` : "Sem referência no recorte"));
  }
  main.append(cards);
  main.append(checks("inflation-codes", "Índices para comparar", general.map(s => [s.code, s.short_name || s.name]), ["433", "189"]));
  const selected = state["inflation-codes"].map(Number);
  const target = measure === "inflation12" && selected.includes(433) ? inflationTarget : undefined;
  if (selected.length) {
    chart(main, selected, measure, rows, "Evolução dos índices de inflação", undefined, { target });
    if (target) main.append(...[targetReading(rows, target)].filter(Boolean));
  }
  else main.append(message("Selecione ao menos um índice."));
  const exported = rows.filter(r => selected.includes(r.code)).map(r => ({date:r.date, code:r.code, name:byCode.get(r.code).name, monthly_pct:r.original, year_to_date_pct:r.inflation_ytd ?? null, trailing_12_months_pct:r.inflation12 ?? null, source:byCode.get(r.code).source, source_url:byCode.get(r.code).source_url, snapshot_id:data.manifest.snapshot_id}));
  if (exported.length) main.append(download("Baixar índices · CSV", exported, "inflacao_indices.csv"), details("Ver dados dos índices", table(exported, [["date","Referência",month],["name","Índice"],["monthly_pct","No mês (%)",number],["year_to_date_pct","No ano (%)",number],["trailing_12_months_pct","Em 12 meses (%)",number]])));
  main.append(el("h3", {}, "Grupos do IPCA"), note("Variação de cada grupo, não a contribuição para o IPCA."));
  if (groups.length) {
    const groupRows = rows.filter(r => groups.some(s => s.code === r.code));
    const months = [...new Set(groupRows.filter(r => finite(r.original)).map(r => r.date))].sort().reverse();
    if (months.length) {
      main.append(filterRow(select("inflation-group-month", "Referência dos grupos", months.map(m => [m,month(m)]), months[0])));
      const monthRows = groups.map(s => {
        const row = groupRows.find(r => r.code === s.code && r.date === state["inflation-group-month"]);
        return {date:state["inflation-group-month"], code:s.code, group:s.modality, monthly_pct:row?.original ?? null, year_to_date_pct:row?.inflation_ytd ?? null, trailing_12_months_pct:row?.inflation12 ?? null, source:s.source, source_url:s.source_url, snapshot_id:data.manifest.snapshot_id};
      });
      main.append(table(monthRows, [["group","Grupo"],["monthly_pct","No mês (%)",number],["year_to_date_pct","No ano (%)",number],["trailing_12_months_pct","Em 12 meses (%)",number]]), download("Baixar grupos · CSV",monthRows,"inflacao_grupos.csv"));
      main.append(checks("inflation-groups", "Grupos no gráfico", groups.map(s => [s.code,s.modality]), ["1635","1636","1639"]));
      if (state["inflation-groups"].length) chart(main,state["inflation-groups"].map(Number),measure,groupRows,"Evolução dos grupos selecionados");
    } else main.append(message("Sem dados dos grupos neste período."));
  } else main.append(note("Os grupos serão exibidos após a primeira coleta validada do catálogo ampliado."));
  main.append(details("Fontes e como interpretar", note("IBGE: IPCA, IPCA-15, INPC e grupos do IPCA. FGV IBRE: IGP-M e INCC-M. Distribuição: BCB/SGS."), note("IPCA-15 tem janela de coleta e cobertura próprias. INCC-M mede custos de construção e não equivale ao INCC-DI ou INCC-10. Os índices medem cestas diferentes."), note("Acumulados calculados por composição das taxas mensais, antes do filtro de período. No ano: janeiro até a referência; em 12 meses: doze meses consecutivos completos. Lacunas não são preenchidas. Arredondamentos podem gerar pequenas diferenças frente aos acumulados oficiais."), el("ul", {}, specs.map(s => el("li", {}, link(s.short_name || s.name,s.source_url))))));
}

function comparison() {
  if (state["comparison-view"] === "periods") {
    main.append(el("div", { class: "filters" }, select("period-view", "Mostrar", [["pair", "Dois períodos"], ["governments", "Todos os governos"], ["crises", "Recessões"]], "pair")));
    if (state["period-view"] !== "pair") return renderAllPeriods(main, data, state["period-view"], { el, state, select, note, message, month, details, charts, table, download, link });
    return renderPeriods(main, data, { el, state, select, note, message, month, details, charts, table, download, link });
  }
  if (state["comparison-view"] === "money")
    return renderMoney(main, data, { el, state, series, select, periodShortcuts, note, message, month, details, charts, table, download, link });
  const available = data.catalog.filter((s) => s.measure_type !== "variation");
  main.append(
    checks(
      "comparison-codes",
      "Indicadores",
      available.map((s) => [s.code, s.name]),
      ["20539", "20631", "20714"],
    ),
    period("comparison"),
  );
  const codes = state["comparison-codes"].map(Number);
  if (codes.length < 2 || codes.length > 6) {
    main.append(message("Selecione de dois a seis indicadores."));
    return;
  }
  const result = compareBase100(filtered("comparison", data.rows), codes);
  if (!result.base) {
    main.append(
      message(
        "Não há mês comum com valores válidos e diferentes de zero. Ajuste o período ou os indicadores.",
      ),
    );
    return;
  }
  main.append(
    note(
      `Mês-base comum: ${month(result.base)} = 100. O gráfico começa no primeiro mês do recorte em que todas as séries têm valor válido e diferente de zero.`,
    ),
  );
  chart(main, codes, "base100", result.rows, "Evolução relativa · base 100");
  main.append(
    note(
      "Índice = valor original ÷ valor no mês-base × 100. 120 significa alta de 20% em relação à base, não 20 pontos percentuais. A normalização não corrige inflação, sazonalidade ou diferenças de conceito. Lacunas permanecem vazias; o fim do histórico pode variar por série.",
    ),
  );
  if (result.rows.some((r) => r.date === result.base && r.original < 0))
    main.append(
      message(
        "Há denominador negativo no mês-base: a direção do índice se inverte em relação ao valor original. Interprete com cautela.",
        "alert",
      ),
    );
  const exported = result.rows.map((r) => ({
    code: r.code,
    name: byCode.get(r.code).name,
    date: r.date,
    original: r.original,
    original_unit: byCode.get(r.code).unit,
    base100: r.base100,
    base_month: result.base,
    snapshot_id: data.manifest.snapshot_id,
  }));
  main.append(
    download("Baixar comparação · CSV", exported, "comparacao_base100.csv"),
    details("Ver valores comparados", table(exported, [
      ["name", "Indicador"], ["date", "Referência", month], ["original", "Valor original", number],
      ["original_unit", "Unidade"], ["base100", "Base 100", number],
    ])),
    note(
      "Taxas mensais de inflação não são indexadas nesta comparação; consulte seus acumulados no explorador.",
    ),
  );
}
function family() {
  if (state["family-view"] === "pressure")
    return renderPressure(main, data, { el, state, series, select, metric, month, number, note, message, details, charts, table, download, link });
  main.append(latestCards(familyIndicators), period("family"));
  const rows = filtered("family", data.rows);
  if (!rows.length) {
    main.append(message("Não há observações no intervalo selecionado."));
    return;
  }
  const grid = el("div", { class: "grid2" });
  main.append(grid);
  for (const code of [29037, 29034, 21084, 21083])
    chart(grid, [code], "original", rows);
  // A mesma nota contábil vale para os dois gráficos de inadimplência.
  const [accounting, ...repeated] = grid.querySelectorAll(".methodology-break");
  for (const box of repeated) {
    grid.querySelector(`[aria-describedby="${box.id}"]`).setAttribute("aria-describedby", accounting.id);
    box.remove();
  }
  if (accounting) grid.after(accounting);
  main.append(note("A inadimplência mede a parcela da carteira de crédito em atraso, não a parcela de pessoas."));
}
function contextPanel(page, code, metric, rows) {
  return historyPanel(page, byCode.get(code), metric, rows, data.manifest, {
    el, state, select, month, quarter, note,
  });
}
function explorer() {
  const controls = el(
    "div",
    { class: "filters" },
    select(
      "explorer-code",
      "Indicador",
      data.catalog.map((s) => [s.code, s.name]),
      432,
    ),
  );
  const code = Number(state["explorer-code"]),
    spec = byCode.get(code),
    labels = transformLabels(code);
  controls.append(
    select(
      "explorer-metric",
      "Transformação",
      spec.allowed_transforms.map((m) => [m, labels[m]]),
      "original",
    ),
  );
  controls.append(...period("explorer", series.get(code)).children);
  main.append(controls);
  if (code === 432) main.append(note("A Selic considera apenas meses concluídos."));
  const metricName = state["explorer-metric"];
  if (code === incomeCommitmentCode) {
    const sourceNote = "O BCB já publica uma média móvel de 3 meses com ajuste sazonal.";
    const info = metricName === "ma3"
      ? message(sourceNote + " A média adicional combina três valores consecutivos dessa série e pode atenuar mudanças recentes. Para ver a série oficial, selecione “Original do BCB”.", "alert")
      : note(sourceNote);
    info.id = "explorer-average-note";
    controls.querySelector("#explorer-metric").setAttribute("aria-describedby", info.id);
    main.append(info);
  }
  let rows = filtered("explorer", series.get(code));
  if (!rows.length) {
    main.append(
      message("Não há observações no intervalo selecionado. Amplie o período."),
    );
    return;
  }
  if (metricName === "base100") {
    rows = rebase(rows);
    const first = rows.find((r) => finite(r.original));
    main.append(
      note(
        `Base 100 recalculada no primeiro valor válido do período selecionado: ${month(first?.date)}. Base zero gera ausência.`,
      ),
    );
  }
  if (metricName === "real")
    main.append(
      note(
        `Deflação pelo IPCA encadeado; mês-base ${data.manifest.price_base_month}. Sem inflação disponível, o valor real permanece ausente.`,
      ),
    );
  const title = metricName === "ma3" || code === incomeCommitmentCode
    ? `${spec.name} · ${labels[metricName]}` : undefined;
  main.append(contextPanel("explorer", code, metricName, rows));
  if (supportsMoney(spec))
    main.append(el("a", { href: shareHash("comparison", {
      "comparison-view": "money", "money-code": String(code),
      "money-metric": ["real_yoy_pct", "yoy_pct"].includes(metricName) ? "growth" : "level",
      moneystart: rows[0].date,
      moneyend: state.explorerend === defaults.explorerend ? undefined : rows.at(-1).date,
    }) }, "Comparar valores nominais e reais"));
  chart(main, [code], metricName, rows, title);
  const header = key => ["original", "ma3"].includes(key) ? labels[key] : columnLabel(key);
  const exported = rows.map((r) => ({
    code,
    date: r.date,
    reference_period: spec.frequency === "Q" ? quarter(r.date) : month(r.date),
    frequency: spec.frequency,
    name: spec.name,
    unit: spec.unit,
    original: r.original,
    ...(metricName === "original" ? {} : { [metricName]: r[metricName] }),
    transformed_unit: unit(spec, metricName, data.manifest),
    source: spec.source || "Banco Central do Brasil / SGS",
    source_url: spec.source_url,
    snapshot_id: data.manifest.snapshot_id,
  }));
  const actions = el(
    "div",
    { class: "actions" },
    download(
      "Baixar dados filtrados · CSV",
      exported,
      `sgs_${code}_${metricName}.csv`,
      undefined,
      header,
    ),
  );
  const excel = el(
    "button",
    {
      type: "button",
      id: "download-excel",
      onclick: async () => {
        excel.disabled = true;
        excel.textContent = "Preparando Excel…";
        try {
          const { excelFile } = await resilient(() => import("./excel.js"));
          const content = await excelFile({ ...data, labels }, rows, spec, metricName, [
            state.explorerstart,
            state.explorerend,
          ]);
          save(
            content,
            `sgs_${code}_${metricName}_${data.manifest.snapshot_id.slice(0, 8)}.xlsx`,
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          );
        } catch {
          actions.after(
            message(
              "Não foi possível gerar o Excel. Tente novamente.",
              "error",
            ),
          );
        } finally {
          excel.disabled = false;
          excel.textContent = "Baixar dados filtrados · Excel";
        }
      },
    },
    "Baixar dados filtrados · Excel",
  );
  actions.append(excel);
  main.append(
    actions,
    note(
      "O Excel inclui o recorte exibido, unidades, fonte, metodologia e identificação da coleta.",
    ),
    details("Ver tabela", table(exported, [
      ["code", header("code")], ["reference_period", header("reference_period")],
      ...[...new Set(["original", metricName])].map(key => [key, header(key), v => number(v, code === 3698 ? 4 : 2)]),
      ["transformed_unit", header("transformed_unit")],
    ])),
  );
}
function relations() {
  renderRelations(main, data, { series, byCode, dates, el, state, select, note, message,
    period, month, number, details, charts, table, download, link, render });
}
let revisionEvents;
function revisions() {
  main.append(
    note(
      "Compara valores originais entre coletas publicadas. A data de detecção não é a data oficial de divulgação ou revisão pelo Bacen.",
    ),
  );
  const meta = data.history_meta;
  if (!meta) {
    main.append(message("Esta base ainda não contém comparações registradas."));
    return;
  }
  const file = data.history_file;
  if (revisionEvents?.hash !== file.sha256)
    revisionEvents = { hash: file.sha256, pending: loadDataset(file, "history").then(payload => {
      if (payload.schema_version !== 1 || payload.snapshot_id !== data.manifest.snapshot_id || !Array.isArray(payload.events))
        throw new Error("Histórico inválido");
      return payload.events;
    }) };
  const current = revisionEvents;
  if (current.result) return revisionHistory(meta, current.result);
  const loading = message("Carregando o histórico de revisões…");
  main.append(loading);
  current.pending.then(result => {
    current.result = result;
    if (loading.isConnected && revisionEvents === current) render();
  }).catch(() => {
    if (revisionEvents === current) revisionEvents = null;
    if (loading.isConnected) loading.replaceWith(
      message("Não foi possível validar o histórico de revisões.", "error"),
      el("button", { type: "button", onclick: render }, "Tentar novamente"));
  });
}
function revisionHistory(meta, events) {
  const comparison = meta.comparisons.at(-1);
  main.append(
    note(`Última comparação: ${localTime(comparison.detected_at)} · Brasília`),
  );
  const metrics = el("div", { class: "kpis" });
  for (const [key, label] of Object.entries(eventLabels))
    metrics.append(metric(label, comparison.counts[key]));
  main.append(
    metrics,
    note(
      `Histórico acompanhado desde ${localTime(meta.baseline_created_at)} · ${meta.comparisons.length} comparações registradas.`,
    ),
  );
  if (Object.values(comparison.counts).every((n) => n === 0))
    main.append(
      message(
        "Nenhuma mudança nos valores originais na última comparação. Isso não apaga eventos de coletas anteriores.",
      ),
    );
  if (!events.length)
    main.append(
      message(
        "Ainda não foram detectadas mudanças desde o início do acompanhamento.",
      ),
    );
  else {
    const codes = [...new Set(events.map((e) => e.code))].sort(
      (a, b) => Number(a) - Number(b),
    );
    main.append(
      details(
        "Filtrar séries",
        checks(
          "revision-codes",
          "Séries",
          codes.map((code) => [
            code,
            `SGS ${code} · ${byCode.get(Number(code))?.name || code}`,
          ]),
        ),
      ),
      checks("revision-types", "Tipo de mudança", Object.entries(eventLabels)),
    );
    const detectedDates = events
      .map((e) => brDate(new Date(e.detected_at)))
      .sort();
    followDefault("revision-start", detectedDates[0]);
    followDefault("revision-end", detectedDates.at(-1));
    const filters = el("div", { class: "filters" }), results = el("div");
    let filtered = [];
    const show = () => {
      const [start, end] = [state["revision-start"], state["revision-end"]];
      filtered = start > end ? [] : events
        .map((e) => ({ e, day: brDate(new Date(e.detected_at)) }))
        .filter(({ e, day }) =>
          state["revision-codes"].includes(e.code) &&
          state["revision-types"].includes(e.event_type) &&
          day >= start && day <= end)
        .map(({ e }) => e)
        .sort(
          (a, b) =>
            b.detected_at.localeCompare(a.detected_at) ||
            b.reference_date.localeCompare(a.reference_date),
        );
      results.replaceChildren(start > end
        ? message("Selecione um período de detecção válido.")
        : table(
          filtered.map((e) => ({
            ...e,
            event_label: eventLabels[e.event_type],
          })),
          [
            ["detected_at", "Detectado em · Brasília", localTime],
            ...eventColumns,
          ],
          true,
        ));
      exportButton.hidden = start > end;
    };
    const exportButton = el("button", { type: "button", "data-csv": true, onclick: () => save(csv(
      filtered, Object.keys(events[0]), state["csv-profile"] || "excel"), "historico_revisoes.csv") },
    "Baixar histórico filtrado · CSV");
    // Cada tecla muda a data. Aplicar só ao sair do campo e sem recriá-lo, para manter o foco.
    const apply = (key, input) => {
      if (!input.value) input.value = defaults[key];
      if (input.value === state[key]) return;
      state[key] = input.value;
      show();
      updateLinks();
      announce("Dados atualizados. " + input.getAttribute("aria-label"));
    };
    for (const [key, label] of [
      ["revision-start", "Detecção inicial"],
      ["revision-end", "Detecção final"],
    ]) {
      filters.append(
        el(
          "label",
          { for: key },
          label,
          el("input", {
            id: key,
            type: "date",
            "aria-label": label,
            value: state[key],
            min: detectedDates[0],
            max: detectedDates.at(-1),
            onblur: (e) => apply(key, e.target),
            onkeydown: (e) => { if (e.key === "Enter") apply(key, e.target); },
          }),
        ),
      );
    }
    show();
    main.append(filters, results, exportButton);
  }
  main.append(
    note(
      "Diferença = valor novo − valor anterior. Para taxas, em pontos percentuais; demais séries na unidade original. Novas observações não têm valor anterior nem diferença.",
    ),
  );
  const comparisons = meta.comparisons.map((c) => ({
    previous_snapshot_id: c.previous_snapshot_id,
    snapshot_id: c.snapshot_id,
    detected_at: c.detected_at,
    ...c.counts,
  }));
  main.append(
    details(
      "Comparações entre coletas, inclusive sem mudanças",
      table(comparisons, [["detected_at", "Comparação em · Brasília", localTime],
        ...Object.entries(eventLabels)]),
      download(
        "Baixar registro de comparações · CSV",
        comparisons,
        "comparacoes_coletas.csv",
      ),
    ),
  );
  const ids = [
      meta.baseline_snapshot_id,
      ...meta.comparisons.map((c) => c.snapshot_id),
    ],
    moments = [
      meta.baseline_created_at,
      ...meta.comparisons.map((c) => c.detected_at),
    ],
    opts = ids.map((id, i) => [
      id,
      localTime(moments[i]),
    ]);
  const box = details(
    "Comparar duas coletas",
    note(
      "Diferença líquida dos valores originais entre duas bases. Revisões intermediárias que se anulam não aparecem aqui. Horários de registro em Brasília.",
    ),
  );
  const controls = el(
    "div",
    { class: "filters" },
    select("compare-initial", "Coleta inicial", opts.slice(0, -1), ids.at(-2)),
    select("compare-final", "Coleta final", opts.slice(1), ids.at(-1)),
  );
  const results = el("div", { id: "comparison-result" });
  controls.append(
    el(
      "button",
      {
        id: "compare-button",
        onclick: () => {
          results.replaceChildren();
          try {
            const compared = compareCollections(
              events,
              meta,
              state["compare-initial"],
              state["compare-final"],
            );
            const counts = el(
              "div",
              { class: "kpis" },
              metric("Observações com diferença líquida", compared.length),
              metric(
                "Indicadores afetados",
                new Set(compared.map((e) => e.code)).size,
              ),
              metric(
                "Revisões líquidas",
                compared.filter((e) => e.event_type === "revision").length,
              ),
              metric(
                "Observações adicionadas",
                compared.filter((e) => e.event_type === "added_observation")
                  .length,
              ),
            );
            results.append(
              counts,
              compared.length
                ? table(
                    compared.map((e) => ({
                      ...e,
                      event_label:
                        e.event_type === "revision"
                          ? "Revisão líquida"
                          : "Observação adicionada",
                    })),
                    eventColumns,
                  )
                : message(
                    "Nenhuma diferença nos valores originais entre as duas coletas. Podem existir revisões intermediárias que se anularam.",
                  ),
              download(
                "Baixar comparação · CSV",
                compared,
                `comparacao-${state["compare-initial"]}-${state["compare-final"]}.csv`,
                [
                  "code",
                  "name",
                  "reference_date",
                  "event_type",
                  "old_value",
                  "new_value",
                  "difference",
                  "unit",
                  "difference_unit",
                  "previous_snapshot_id",
                  "snapshot_id",
                ],
              ),
              note(
                "Adições incluem novos meses, lacunas preenchidas e séries incluídas. A comparação não altera a base publicada.",
              ),
            );
          } catch (error) {
            results.append(message(error.message, "alert"));
          }
        },
      },
      "Comparar coletas",
    ),
  );
  box.append(controls, results);
  if (state["compare-initial"] || state["compare-final"])
    box.open = Boolean(state.comparisonOpen);
  box.addEventListener("toggle", () => (state.comparisonOpen = box.open));
  main.append(box);
}
function methodology() {
  return details(
    "Metodologia econômica completa",
    el("div", { class: "methodology" }, data.methodology),
  );
}
function dictionary() {
  const filters = el("div", { class: "filters dictionary-filters" },
    textInput("dictionary-search", "Buscar por nome ou código SGS"));
  main.append(filters);
  const query = state["dictionary-search"].toLocaleLowerCase("pt-BR"),
    matches = data.catalog.filter((s) =>
      `${s.code} ${s.name} ${s.official_name || ""}`
        .toLocaleLowerCase("pt-BR")
        .includes(query),
    );
  if (!matches.length) main.append(message("Nenhum indicador encontrado."));
  else {
    filters.append(select("dictionary-code", "Indicador",
      matches.map((s) => [s.code, `${s.code} · ${s.name}`])));
    const spec = byCode.get(Number(state["dictionary-code"])),
      observed = series.get(spec.code).filter((r) => finite(r.original)),
      rolling = spec.reference_period === "trimestre móvel",
      period = spec.frequency === "Q" ? quarter : rolling ? laborPeriod : month,
      base = priceBaseMonth(spec, data.manifest),
      explanation = interpretations.by_code[spec.code] ?? interpretations.by_classification[spec.classification];
    main.append(
      el("h3", {}, spec.official_name || spec.name),
      el("p", { class: "indicator-reading" }, explanation || spec.description || "Consulte a fonte oficial."),
      details("Conceito no catálogo", el("p", {}, spec.description || "Conceito não informado.")),
      table(
        [
          ["Código SGS", String(spec.code)],
          ["Produtor", spec.producer || "Não informado"],
          ["Distribuidor", spec.distributor || "Não informado"],
          ["Unidade no painel", spec.unit],
          [
            "Unidade nos metadados oficiais",
            spec.official_unit || "Não informada",
          ],
          [
            "Periodicidade de origem",
            spec.frequency === "Q" ? "Trimestral" : spec.frequency === "D" ? "Diária" : "Mensal",
          ],
          ["Periodicidade no painel", spec.frequency === "Q" ? "Trimestral" : rolling ? "Mensal · trimestre móvel" : "Mensal"],
          ["Tratamento temporal", timeTreatment(spec)],
          ...(base === "Não se aplica" ? [] : [["Mês-base dos valores reais", base === "Indisponível" ? base : month(base)]]),
          ["Categoria", spec.classification],
          ["Segmento", spec.segment],
          ["Modalidade", spec.modality],
          ["Recursos", spec.resources],
          [
            "Período com valores na base",
            observed.length
              ? period(observed[0].date) + " a " + period(observed.at(-1).date)
              : "Sem valores válidos",
          ],
          [
            "Metadados conferidos em",
            spec.metadata_verified_at || "Não informado",
          ],
        ].map(([field, value]) => ({ field, value })),
        [
          ["field", "Campo"],
          ["value", "Informação"],
        ],
      ),
      link("Consultar fonte oficial e metadados", spec.source_url),
      el("h3", {}, "Limitações e comparabilidade"),
      el("ul", { class: "indicator-limits" }, (spec.limitations || []).map((text) => el("li", {}, text))),
      ...(spec.classification === "Inadimplência"
        ? [link("Estudo do Banco Central sobre a mudança contábil de 2025", accountingChange.source)]
        : []),
      el("h3", {}, "Transformações disponíveis"),
      table(
        spec.allowed_transforms.map((m) => ({
          label: transformLabels(spec.code)[m],
          unit: unit(spec, m, data.manifest),
          formula: data.formulas[m],
        })),
        [
          ["label", "Transformação"],
          ["unit", "Unidade"],
          ["formula", "Cálculo e leitura"],
        ],
      ),
      note("Identificador da coleta · " + data.manifest.snapshot_id),
    );
  }
  main.append(
    methodology(),
    el(
      "button",
      {
        onclick: () =>
          save(
            JSON.stringify(data.catalog, null, 2),
            "dicionario_indicadores.json",
            "application/json",
          ),
      },
      "Baixar catálogo · JSON",
    ),
  );
}
function brDate(date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
const fact = (label, value) => el("div", {}, el("dt", {}, label), el("dd", {}, value));
function quality() {
  if (data.focus?.rows?.length) {
    const last = data.focus.rows.at(-1);
    main.append(el("h3", {}, "Pesquisa Focus · Juro real ex-ante"),
      note(`Estimativa do Observatório · Última pesquisa de ${last.survey_date.split("-").reverse().join("/")} · Coleta em ${localTime(data.focus.collected_at)}. A atualização é independente das séries do SGS.`),
      el("div", { class: "actions" },
        el("a", { href: shareHash("credit", { "credit-view": "focus" }) }, "Abrir juro real ex-ante"),
        el("a", { href: shareHash("credit", { "credit-view": "focus-actual" }) }, "Abrir Focus × realizado"),
        link("Expectativas de mercado do BCB", focusSource)));
  }
  if (data.treasury?.rows?.length) {
    const t = data.treasury;
    main.append(el("h3", {}, "Tesouro Nacional · Governo Central"),
      note(`Receitas e despesas primárias · ${month(t.rows[0].date)} a ${month(t.rows.at(-1).date)} · Coleta em ${localTime(t.collected_at)}. A série tem atualização própria e CSV na aba de receitas e despesas.`),
      el("div", { class: "actions" },
        el("a", { href: shareHash("fiscal", { "fiscal-view": "tesouro" }) }, "Abrir receitas e despesas"),
        link("Consultar série histórica do Tesouro", t.source_url)));
  }
  if (/^series-[a-f0-9]{16}\.parquet$/.test(data.parquet?.file)) {
    main.append(
      el("h3", {}, "Dados públicos"),
      el("a", { href: "./" + data.parquet.file, download: true }, "Baixar todas as séries · Parquet"),
      note("Histórico completo do catálogo na versão exibida. Inclui unidades, fontes e transformações."),
      link("Consultar o dicionário e exemplos de leitura", "https://github.com/lukasmonken/observatorio-credito-brasil/blob/main/docs/dados-publicos.md"),
    );
  }
  const m = data.monitoring || {},
    [status, text] = health(data.monitoring, data.manifest);
  main.append(
    el("h3", {}, "Monitoramento da atualização"),
    message(text, status === "ok" ? "" : "alert"),
    el(
      "dl",
      { class: "facts" },
      fact("Última tentativa · Brasília", localTime(m.started_at)),
      fact(
        "Último sucesso · Brasília",
        localTime(m.last_success_at || data.manifest.created_at),
      ),
      fact(
        "Duração da tentativa",
        m.duration_seconds == null
          ? "Não registrada"
          : m.duration_seconds + " s",
      ),
    ),
  );
  if (m.failed_series?.length)
    main.append(
      message("Séries com falha: " + m.failed_series.join(", "), "alert"),
    );
  if (m.stage && status !== "ok") main.append(note("Etapa registrada: " + m.stage));
  main.append(
    note(
      "Coleta diária prevista às 19h17 de Brasília. Alerta após 36 horas sem sucesso. Duração até a validação, sem o envio ao GitHub.",
    ),
    link(
      "Consultar execuções e diagnóstico no GitHub Actions",
      "https://github.com/lukasmonken/observatorio-credito-brasil/actions",
    ),
    el("h3", {}, "Atualidade das séries"),
  );
  const today = brDate(new Date()),
    freshness = data.catalog.map((s) => {
      const last = series.get(s.code).findLast((r) => finite(r.original));
      return {
        code: s.code,
        name: s.name,
        last: last ? (s.frequency === "Q" ? quarter(last.date) : month(last.date)) : "—",
        ...seriesFreshness(s, last?.date, today, data.freshness?.[s.code]),
      };
    });
  qualityDate = today;
  const alerts = freshness.filter((row) => row.status === "Acima do limite").length;
  if (alerts) {
    freshness.sort((a, b) => Number(b.status === "Acima do limite") - Number(a.status === "Acima do limite"));
    main.append(message(`Acima do limite em ${alerts} de ${freshness.length} séries. Confira as primeiras linhas.`, "alert"));
  }
  main.append(
    note("Os dias contam desde o fim do mês ou trimestre. A data limite indica até quando aguardar a próxima referência. A agenda do BCB é uma previsão por grupo."),
    table(freshness, [
      ["code", "SGS"],
      ["name", "Indicador"],
      ["last", "Última referência"],
      ["lag", "Dias desde o fechamento"],
      ["deadline", "Data limite", (d) => d ? d.split("-").reverse().join("/") : "—"],
      ["basis", "Critério"],
      ["status", "Situação"],
    ]),
    note("Um alerta indica que vale conferir a série. A coleta pode ter sido concluída com sucesso mesmo sem uma referência nova."),
    link("Consultar a agenda de divulgações do BCB", "https://www.bcb.gov.br/estatisticas/notas_calendario"),
    el("h3", {}, "Base publicada"),
    note(
      `Execução: ${data.manifest.summary.successes} séries atualizadas; ${data.manifest.summary.failures} falhas. Mês-base dos valores reais: ${month(data.manifest.price_base_month)}.`,
    ),
    details("Cobertura das séries",
      table(
        data.catalog.map((s) => ({
          code: s.code,
          name: s.name,
          unit: s.unit,
          frequency: s.frequency === "Q" ? "Trimestral" : "Mensal",
          start: s.coverage_observed.start,
          end: s.coverage_observed.end,
          source: s.source_url,
        })),
        [
          ["code", "SGS"], ["name", "Indicador"], ["unit", "Unidade"], ["frequency", "Periodicidade"],
          ["start", "Início", month], ["end", "Fim", month],
          ["source", "Fonte", (url) => link("Consultar", url)],
        ],
      )),
    details("Validações da coleta",
      note("Verificações feitas no momento da coleta. A atualidade das séries, acima, usa a data de hoje em Brasília."),
      table(data.quality, [
        ["code", "SGS"], ["check_name", "Verificação", (key) => checkNames[key] || key],
        ["severity", "Resultado", (key) => key === "warning" ? "Atenção" : key === "info" ? "Sem alerta" : key],
        ["message", "Mensagem"],
      ])),
    methodology(),
  );
}
const checkNames = { coverage: "Cobertura", schema: "Formato", large_change: "Variação atípica" };
// Bases maiores só são baixadas ao abrir a página que as usa.
async function loadDataset({ file, sha256 }, prefix) {
  if (!/^[a-f0-9]{64}$/.test(sha256) || file !== prefix + "-" + sha256.slice(0, 16) + ".json")
    throw new Error("Identificação de arquivo inválida");
  const response = await fetch(file);
  if (!response.ok) throw new Error("Arquivo indisponível");
  const bytes = await response.arrayBuffer();
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map(x => x.toString(16).padStart(2, "0")).join("");
  if (hash !== sha256) throw new Error("Falha de integridade");
  return JSON.parse(new TextDecoder().decode(bytes));
}
async function loadInstitutions(file) {
  const payload = await loadDataset(file, "ifdata");
  if (payload.collected_at !== file.collected_at) throw new Error("Dados do IFData inválidos");
  const { source_url, collected_at } = payload;
  return { source_url, collected_at, rows: unpackIfdata(payload) };
}
// O histórico das instituições é independente do SGS.
let institutions;
function ifdata() {
  const file = data.ifdata_file;
  if (!file) {
    main.append(message("O IFData ainda não está disponível nesta versão."));
    return;
  }
  if (institutions?.hash !== file.sha256)
    institutions = { hash: file.sha256, pending: resilient(() => loadInstitutions(file)) };
  const current = institutions;
  if (current.result) {
    renderIfdata(main, current.result, { el, state, select, note, message, month, number, details,
      charts, table, download, link, render });
    return;
  }
  const loading = message("Carregando as instituições financeiras…");
  main.append(loading);
  current.pending.then(result => {
    current.result = result;
    if (loading.isConnected && institutions === current) render();
  }).catch(() => {
    if (institutions === current) institutions = null;
    if (loading.isConnected) loading.replaceWith(
      message("Não foi possível validar a base do IFData.", "error"),
      el("button", { type: "button", onclick: () => location.reload() }, "Tentar novamente"));
  });
}
function ibgeSource(page) {
  if (page === "calendar") return "Agendas do Banco Central e do IBGE";
  if (page === "calculators" && state["calculators-view"] !== "calculator") return "Simulações com dados do Banco Central, IBGE e FipeZAP";
  if (page === "bulletin") return "Dados do Banco Central e do IBGE · Coleta: " + data.manifest.as_of.split("-").reverse().join("/");
  if (page === "labor" && state["labor-view"] === "regional")
    return "IBGE · PNAD Contínua trimestral · Desocupação regional";
  if (page === "inflation" && state["inflation-view"] === "detail")
    return "IBGE · SIDRA · Inflação por localidade";
  if (page === "calculators" || (page === "inflation" && state["inflation-view"] === "calculator"))
    return "IPCA e INPC do IBGE, IGP-M da FGV · Distribuição pelo Banco Central";
  return "";
}
function updateLinks() {
  const hash = pageHash(currentPage());
  if (location.hash !== hash) history.replaceState(null, "", hash);
  for (const [key] of pages) document.querySelector(`nav a[data-page="${key}"]`).href = key === "calculators" ? "#calculators" : pageHash(key);
  const field = document.getElementById("share-url");
  if (field) field.value = location.href;
}
// Abre no menu a seção da página atual. A Visão geral não tem segunda linha.
function markPage(page) {
  for (const a of nav.querySelectorAll("a")) {
    if (a.dataset.page !== page) { a.removeAttribute("aria-current"); continue; }
    a.setAttribute("aria-current", "page");
    openSection(a.closest(".nav-group")?.querySelector("button"));
    const strip = a.closest(".nav-links");
    if (strip) strip.scrollLeft = a.offsetLeft - 16;
  }
}
// Enquanto a base não chega, só a Visão geral tem conteúdo próprio, vindo do HTML.
const summaryNodes = [...main.childNodes];
function showLoading() {
  const page = currentPage();
  markPage(page);
  document.title = titleOf(page) + " · Observatório Econômico do Brasil";
  main.replaceChildren(...(page === "overview" ? summaryNodes : [
    el("h2", { id: "page-heading" }, titleOf(page)), message("Carregando dados…")]));
}
// O campo usado continua no mesmo ponto da tela, mesmo que o conteúdo acima dele mude de altura.
// Os gráficos crescem depois de desenhados. Por isso, vale por um instante ou até a pessoa rolar, tocar ou digitar.
let releasePlace = () => {};
function holdPlace(id, top) {
  releasePlace();
  const keep = () => {
    const field = document.getElementById(id), moved = field ? field.getBoundingClientRect().top - top : 0;
    if (Math.abs(moved) > 1) scrollBy(0, moved);
  };
  const watcher = new ResizeObserver(keep), events = ["wheel", "touchstart", "pointerdown", "keydown", "hashchange"];
  const stop = () => {
    watcher.disconnect();
    clearTimeout(timer);
    for (const name of events) window.removeEventListener(name, stop, true);
    releasePlace = () => {};
  };
  const timer = setTimeout(stop, 2000);
  for (const name of events) window.addEventListener(name, stop, { capture: true, passive: true });
  releasePlace = stop;
  keep();
  watcher.observe(main);
}
function render() {
  if (!data) {
    if (!loadFailed) showLoading();
    return;
  }
  const page = currentPage();
  const published = (page === "calculators" ? [] : pageTopics(page)).filter(topic => !topic.id || data.extensions?.[topic.id]);
  const topics = published.filter(topic => !topic.inline);
  const extended = activeTopic(page, state);
  const pageTitle = titleOf(page);
  const changedPage = main.dataset.page !== page;
  const contextOpen = !changedPage && main.querySelector(".history-context")?.open;
  const changedData = main.dataset.snapshot !== data.manifest.snapshot_id;
  const previousDetails = page === "overview" && (!changedPage || !main.dataset.page)
    ? main.querySelector(".technical-details") : null;
  main.dataset.page = page;
  main.dataset.snapshot = data.manifest.snapshot_id;
  document.title = pageTitle + " · Observatório Econômico do Brasil";
  const active = document.activeElement,
    focus = active?.id,
    position = active?.type === "search" ? active.selectionStart : null,
    place = focus && !changedPage && scrollY > 0 ? active.getBoundingClientRect().top : null;
  for (const node of main.querySelectorAll(".chart"))
    if (chartsPromise) chartsPromise.then((c) => c.dispose(node));
  main.replaceChildren();
  if (changedPage) markPage(page);
  const isTreasury = page === "fiscal" && state["fiscal-view"] === "tesouro";
  const isFocus = page === "credit" && state["credit-view"] === "focus";
  const isActual = page === "credit" && state["credit-view"] === "focus-actual";
  const t = data.treasury;
  const source = extended ? extended.source : ibgeSource(page);
  metadata.textContent = source ? source : page === "overview" ? "Dados oficiais do Banco Central, IBGE e Tesouro Nacional · Coleta: " + data.manifest.as_of.split("-").reverse().join("/")
    : page === "comparison" && state["comparison-view"] === "money"
    ? "Banco Central e Tesouro Nacional · Correção pelo IPCA do IBGE"
    : isActual ? "Pesquisa Focus e séries do Banco Central · Coleta do catálogo em " + data.manifest.as_of.split("-").reverse().join("/")
    : page === "ifdata" ? (data.ifdata_file
      ? "Banco Central · IFData · Coleta em " + localTime(data.ifdata_file.collected_at) + " (Brasília)"
      : "Banco Central · IFData")
    : isFocus
    ? data.focus?.rows?.length
      ? `Pesquisa Focus · BCB · Coleta em ${localTime(data.focus.collected_at)} · Histórico de ${month(data.focus.rows[0].date)} a ${month(data.focus.rows.at(-1).date)}`
      : "Pesquisa Focus · BCB"
    : isTreasury
    ? t?.rows?.length
      ? `Tesouro Nacional · RTN · Atualização da fonte em ${t.source_updated_at.slice(0, 10).split("-").reverse().join("/")} · Histórico de ${month(t.rows[0].date)} a ${month(t.rows.at(-1).date)}`
      : "Tesouro Nacional · RTN"
    : `${page === "dictionary" ? "Distribuição pelo BCB/SGS" : "Fonte: Banco Central do Brasil"} · Coleta: ${data.manifest.as_of.split("-").reverse().join("/")} · Histórico: ${month(dates[0])}–${month(dates.at(-1))}`;
  main.append(el("h2", { id: "page-heading" }, pageTitle), metadata);
  if (topics.length) {
    main.append(el("div", { class: "panel-views", role: "group", "aria-label": pageTitle },
      ...[[undefined, pageTopics(page)[0].base], ...topics.map(topic => [topic.key, topic.label])].map(([key, label]) => el("a", {
        href: pageHash(page, { [page + "-view"]: key }),
        "aria-current": key === extended?.key ? "page" : null,
      }, label))));
  } else if (["fiscal", "credit", "comparison", "inflation", "family"].includes(page)) {
    const creditView = state["credit-view"] === "combined" ? "combined" : "separate";
    const views = page === "comparison"
      ? [["base", "Base 100"], ["money", "Nominal e real"], ["periods", "Governos e períodos"],
        ...published.map(topic => [topic.key, topic.label])]
      : page === "inflation"
      ? [["general", "Índices de inflação"], ["calculator", "Calculadora"],
        ...published.map(topic => [topic.key, topic.label])]
      : page === "family"
      ? [["indicators", "Indicadores"], ["pressure", "Pressão financeira"]]
      : page === "fiscal"
      ? [["bcb", "Dívidas e resultados · BCB"], ["tesouro", "Receitas e despesas · Tesouro"],
        ...published.map(topic => [topic.key, topic.label])]
      : [[creditView, "Indicadores de crédito"], ["concessions", "Concessões de crédito"], ["focus", "Juro real ex-ante"],
         ["focus-actual", "Focus × realizado"]];
    const activeView = views.find(([key]) => key === state[page + "-view"])?.[0] || views[0][0];
    main.append(el("div", { class: "panel-views", role: "group", "aria-label": pageTitle },
      ...views.map(([key, label]) => el("a", {
        href: pageHash(page, { [page + "-view"]: key }),
        "aria-current": key === activeView ? "page" : null,
      }, label))));
  }
  const tool = page === "calculators" ? tools.find(item => item.view === state["calculators-view"]) : null;
  if (tool) {
    document.title = tool.name + " · Observatório Econômico do Brasil";
    main.append(toolBar(tool.view, { el }));
  }
  const exportSettings = details("Formato dos downloads",
    select("csv-profile", "Formato dos arquivos CSV", [["excel", "Excel em português"], ["analysis", "CSV para análise"]], "excel"),
    note("Excel em português: ponto e vírgula entre colunas, vírgula decimal e cabeçalhos em português. CSV para análise: vírgula entre colunas, ponto decimal e nomes de campos estáveis. Ambos preservam acentos, datas ISO e a precisão dos valores; células vazias indicam ausência."),
    note("CSV não guarda cores nem larguras de coluna. Para uma planilha formatada e identificadores como texto, baixe Excel no Explorador. Ao importar CSV, defina códigos e identificadores como texto para preservar zeros à esquerda."));
  exportSettings.className = "export-settings";
  try {
    if (extended) renderTopic(extended, {main, el, note, select, state, metric, table, details,
      number, month, download, message, charts: panelCharts(page, extended), chart, colors, data, render, textInput, series});
    else ({
      overview,
      inflation,
      labor,
      external,
      activity,
      fiscal,
      comparison,
      credit,
      composition,
      ifdata,
      family,
      explorer,
      relations,
      revisions,
      dictionary,
      quality,
      calendar,
      calculators: () => tool ? correction() : renderCalculators(main, { el, note }),
      bulletin: () => renderBulletin(main, data, { el, select, state, note, details, table }),
    })[page]();
  } catch (error) {
    main.append(
      message(
        error.message === "Selecione um período válido."
          ? error.message
          : "Não foi possível exibir esta seleção. Revise os filtros ou recarregue a página.",
        "error",
      ),
    );
    console.error(error);
  }
  updateLinks();
  // A imagem é montada só quando a pessoa abre o painel, com os números que estão na tela.
  const social = main.querySelector(".kpi") ? details("Imagem para redes sociais") : null;
  social?.addEventListener("toggle", () => {
    if (!social.open || social.children.length > 1) return;
    resilient(() => import("./social.js")).then(m => m.openSocial(social, main, { el, note }))
      .catch(() => social.append(message("Não foi possível abrir esta ferramenta. Confira a conexão.", "error")));
  });
  const field = el("input", { id: "share-url", type: "text", readonly: true, value: location.href, onclick: (e) => e.target.select() });
  const status = el("p", { role: "status", id: "share-status" });
  // O detalhe por região e os temas extras carregam os arquivos depois da página.
  const hasCSV = extended || page === "inflation" || main.querySelector("[data-csv]");
  main.append(el("div", { class: "page-tools" }, hasCSV ? exportSettings : null, social, details("Compartilhar análise",
    el("button", { type: "button", id: "copy-analysis", onclick: async () => {
      try {
        await navigator.clipboard.writeText(field.value);
        status.textContent = "Link copiado.";
      } catch {
        field.focus(); field.select();
        status.textContent = "Selecione e copie o link abaixo.";
      }
    } }, "Copiar link da análise"),
    el("label", { for: "share-url" }, "Link com os filtros selecionados", field), status,
    note("O link preserva os filtros e usa a base disponível ao abrir. Revisões futuras podem alterar os valores; exporte os dados para guardar esta coleta."))));
  if (previousDetails) restoreOverviewDetails(previousDetails, active);
  if (contextOpen) main.querySelector(".history-context")?.setAttribute("open", "");
  if (focus) {
    const replacement = document.getElementById(focus);
    replacement?.focus({ preventScroll: true });
    if (place != null && replacement) holdPlace(focus, place);
    if (position != null && replacement?.type === "search")
      replacement.setSelectionRange(position, position);
  }
  if (changedPage || changedData) announce(pageTitle + " · Dados carregados.");
  else if (active?.matches("select, input") && active.type !== "search") {
    const label = active.getAttribute("aria-label");
    const value = active.selectedOptions?.[0]?.text || active.value;
    announce(label && value ? `Dados atualizados. ${label} · ${value}` : "Dados atualizados.");
  }
  updateHealth();
}
function updateHealth() {
  if (!data) return;
  const [status, text] = health(data.monitoring, data.manifest),
    box = document.getElementById("health");
  box.replaceChildren();
  if (ibgeSource(currentPage()) || activeTopic(currentPage(), state)) return;
  if (currentPage() === "ifdata" || (currentPage() === "fiscal" && state["fiscal-view"] === "tesouro")) return;
  if (currentPage() === "credit" && state["credit-view"] === "focus") {
    const latest = data.focus?.rows?.at(-1)?.survey_date;
    if (latest && Date.now() - Date.parse(latest) > 15 * 86400000)
      box.append(message("A última pesquisa Focus disponível tem mais de 15 dias. Confira a data antes de usar a estimativa.", "alert"));
    return;
  }
  if (status !== "ok") box.append(message(text, "alert"));
  if (data.monitoring_error)
    box.append(message(data.monitoring_error, "alert"));
}
async function load() {
  const response = await fetch("./site.json", { cache: "no-store" });
  if (!response.ok) throw new Error("Base indisponível");
  const config = await response.json();
  if (
    !/^data-[a-f0-9]{16}\.json$/.test(config.data) ||
    !/^[a-f0-9]{64}$/.test(config.sha256)
  )
    throw new Error("Configuração inválida");
  if (config.sha256 === signature) return false;
  const request = await fetch("./" + config.data);
  if (!request.ok) throw new Error("Base indisponível");
  const buffer = await request.arrayBuffer();
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", buffer)),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
  if (hash !== config.sha256) throw new Error("Integridade inválida");
  const payload = JSON.parse(new TextDecoder().decode(buffer));
  if (
    payload.schema_version !== 1 ||
    !Array.isArray(payload.rows) ||
    !Array.isArray(payload.catalog) ||
    payload.manifest.snapshot_id !== config.snapshot_id ||
    payload.rows.length !== payload.manifest.rows
  )
    throw new Error("Formato inválido");
  data = payload;
  signature = hash;
  byCode = new Map(data.catalog.map((s) => [s.code, s]));
  series = new Map(
    data.catalog.map((s) => [
      s.code,
      data.rows
        .filter((r) => r.code === s.code)
        .sort((a, b) => a.date.localeCompare(b.date)),
    ]),
  );
  dates = data.rows.map((r) => r.date).sort();
  document.getElementById("nav-edition").replaceChildren(
    `${data.manifest.series} séries · ${number(data.manifest.rows, 0)} observações`,
    " · Versão " + data.manifest.snapshot_id.slice(0, 8),
  );
  document.getElementById("sidebar-meta").replaceChildren(
    el("div", {}, el("strong", {}, "Última atualização"),
      el("time", { datetime: data.manifest.created_at, title: "Coleta do Banco Central · Horário de Brasília" },
        localTime(data.manifest.created_at))),
    el("button", { type: "button", "aria-label": "Atualizar painel", title: "Atualizar painel",
      onclick: () => location.reload() }, "Atualizar painel"),
  );
  return true;
}
document.body.classList.add("interactive");
const themeButton = document.getElementById("theme-toggle");
function syncThemeButton() {
  const dark = document.documentElement.dataset.theme === "dark";
  const label = dark ? "Ativar modo claro" : "Ativar modo escuro";
  themeButton.setAttribute("aria-label", label);
  themeButton.setAttribute("title", label);
  themeButton.setAttribute("aria-pressed", String(dark));
}
syncThemeButton();
themeButton.addEventListener("click", () => {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  try { if (!personal) localStorage.setItem("observatorio-theme", theme); } catch { /* The toggle still works without storage. */ }
  syncThemeButton();
  render();
});
const accountButton = el("button", { type: "button", id: "account-button", "aria-haspopup": "dialog" }, "Entrar");
let account, personal = false, localPreferences;
accountButton.addEventListener("click", async () => {
  if (!data || accountButton.disabled) return;
  accountButton.disabled = true;
  try {
    if (!account) {
      const { setupAccount } = await resilient(() => import("./account.js"));
      account = setupAccount({
        el, note, button: accountButton,
        context: () => ({
          catalog: data.catalog, series, hash: pageHash(currentPage()),
          pageTitle: main.querySelector("#page-heading").textContent,
          profile: state["csv-profile"] || "excel", theme: document.documentElement.dataset.theme,
          snapshot: data.manifest.snapshot_id,
        }),
        apply: workspace => {
          if (workspace && !personal) localPreferences = {
            theme: document.documentElement.dataset.theme, csv_profile: state["csv-profile"] || "excel",
          };
          personal = !!workspace;
          const preferences = workspace?.version ? workspace : localPreferences;
          if (!preferences) return;
          if (preferences.theme !== "auto") document.documentElement.dataset.theme = preferences.theme;
          state["csv-profile"] = preferences.csv_profile;
          syncThemeButton();
          render();
        },
      });
    }
    account();
  } catch {
    accountButton.textContent = "Tentar entrar novamente";
    announce("A área pessoal está indisponível no momento.");
  } finally { accountButton.disabled = false; }
});
const nav = document.getElementById("nav");
// Uma seção aberta por vez: a segunda linha do menu mostra só as páginas dela.
function openSection(active) {
  for (const button of nav.querySelectorAll(".nav-section"))
    button.setAttribute("aria-expanded", String(button === active));
}
for (const section of sections) {
  const anchors = section.pages.map(([key, label]) => el("a", { href: "#" + key, "data-page": key }, label));
  if (!section.id) { nav.append(...anchors); continue; }
  const heading = el("button", {
    type: "button", class: "nav-section", id: "nav-heading-" + section.id,
    "aria-expanded": "false", "aria-controls": "nav-links-" + section.id,
    onclick: () => openSection(heading.getAttribute("aria-expanded") === "true" ? null : heading),
  }, section.label);
  nav.append(el("div", { class: "nav-group", role: "group", "aria-labelledby": heading.id }, heading,
    el("div", { id: "nav-links-" + section.id, class: "nav-links" }, anchors)));
}
document.getElementById("nav-links-about").append(el("small", { id: "nav-edition" }));
document.documentElement.classList.remove("other-page");
if (currentPage() === "overview") markPage("overview");
else showLoading();
window.addEventListener("beforeprint", () => {
  for (const svg of document.querySelectorAll(".js-plotly-plot .main-svg"))
    svg.setAttribute("viewBox", ["0 0", ...["width", "height"].map(name => Math.round(svg.getAttribute(name)))].join(" "));
});
window.addEventListener("afterprint", () => {
  for (const svg of document.querySelectorAll(".js-plotly-plot .main-svg")) svg.removeAttribute("viewBox");
});
document.querySelector(".skip").addEventListener("click", (event) => {
  // The hash stores the analysis and its filters. Move focus within this page.
  event.preventDefault();
  main.focus();
  main.scrollIntoView({ block: "start" });
});
let newer = false;
window.addEventListener("hashchange", () => {
  // Com versão nova no ar, a troca de tela é o momento de atualizar a página.
  if (newer && reloadTo(newer)) return;
  const restored = readShare(location.hash);
  for (const key of pageKeys[restored.page]) { delete state[key]; delete defaults[key]; }
  Object.assign(state, restored.state);
  render();
  // Volta ao começo só quando ele já saiu da tela. Senão, a página fica onde está.
  main.focus({ preventScroll: true });
  if (main.getBoundingClientRect().top < 0) main.scrollIntoView({ block: "start" });
});
resilient(load)
  .then(() => { render(); themeButton.before(accountButton); })
  .catch(() => {
    loadFailed = true;
    main.replaceChildren(
      message(
        "Não foi possível carregar a base validada. Verifique sua conexão e tente novamente.",
        "error",
      ),
      el("button", { onclick: () => location.reload() }, "Tentar novamente"),
    );
  });
setInterval(() => {
  const shown = { quality: qualityDate, overview: releasesDate, calendar: releasesDate }[currentPage()];
  if (data && shown && shown !== brDate(new Date())) render();
  else updateHealth();
}, 60000);
document.addEventListener("visibilitychange", async () => { if (!document.hidden && data) newer = await outdated(); });
setInterval(async () => {
  try {
    if ((newer = await outdated())) return;
    if (await load()) render();
  } catch {
    document
      .getElementById("health")
      .append(
        message(
          "Não foi possível verificar uma nova versão. Esta página mantém a última base carregada.",
          "alert",
        ),
      );
  }
}, 300000);
