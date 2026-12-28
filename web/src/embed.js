import "./style.css";
import { accountingChange, coversAccountingChange, inflationTarget } from "./credit-context.js";
import { embedPeriod, readEmbed } from "./embed-options.js";
import { colors, compareBase100, embedTitle, finite, periodRows, rebase } from "./model.js";
import { shareHash } from "./share.js";

const main = document.querySelector("main"), options = readEmbed(location.search, location.hash);
document.documentElement.dataset.theme = options?.theme || "light";
const month = date => date.slice(5, 7) + "/" + date.slice(0, 4);
const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const site = (text, hash = "") => make("a", { href: "./" + hash, target: "_blank", rel: "noopener", textContent: text });

async function load(code) {
  const response = await fetch("./embed/" + code + ".json");
  if (!response.ok) throw new Error("Série indisponível: " + code);
  return response.json();
}

async function loadSeries({ codes, metric }) {
  const items = await Promise.all(codes.map(load));
  if (items.some(s => !s.metrics[metric])) throw new Error("Medida indisponível");
  const units = [...new Set(items.map(s => s.metrics[metric].unit))];
  if (units.length > 2) throw new Error("Mais de duas unidades");
  const all = items.flatMap(s => s.dates.map((date, i) => ({
    code: s.code, date, reference_period: s.periods[i], original: s.values.original[i],
    [metric]: s.values[metric === "base100" ? "original" : metric][i],
  })));
  const { start, end } = embedPeriod(all.filter(r => finite(r[metric])).map(r => r.date), options);
  let rows = periodRows(all, start, end);
  if (metric === "base100") rows = codes.length > 1 ? compareBase100(rows, codes).rows : rebase(rows);
  const series = items.map((s, i) => ({ code: s.code, name: s.short_name || s.name, unit: s.metrics[metric].unit, metric,
    rows: rows.filter(r => r.code === s.code), color: colors[i % colors.length] }));
  for (const s of series) s.methodologyBreak = coversAccountingChange(s.code, s.rows, metric);
  return { series, units, title: embedTitle(items, items[0].metrics[metric][codes.length > 1 ? "group" : "label"]),
    source: `Fonte: BCB/SGS ${codes.join(", ")}`, methodologyBreak: series.some(s => s.methodologyBreak) ? accountingChange : undefined,
    target: metric === "inflation12" && codes.includes(433) ? inflationTarget : undefined,
    link: codes.length === 1 ? shareHash("explorer", { "explorer-code": String(codes[0]), "explorer-metric": metric }) : "" };
}

async function loadTopic({ panel, index, years }) {
  const { loadPanel } = await import("./embed-panel.js");
  const { series, units, meta, link } = await loadPanel(panel, index);
  if (years) {
    const { start } = embedPeriod(series.flatMap(s => s.rows.filter(r => finite(r[s.metric])).map(r => r.date)), { years });
    for (const s of series) s.rows = s.rows.filter(r => r.date >= start);
  }
  return { series, units, title: meta.title, source: /^Fonte/.test(meta.source) ? meta.source : "Fonte: " + meta.source,
    methodologyBreak: meta.methodologyBreak, link };
}

async function draw() {
  if (!options) throw new Error("Endereço inválido");
  const [{ series, units, title, source, methodologyBreak, target, link }, { drawLines }] =
    await Promise.all([options.panel ? loadTopic(options) : loadSeries(options), import("./charts.js")]);
  const label = row => row.reference_period || month(row.date);
  const valid = series.flatMap(s => s.rows.filter(r => finite(r[s.metric]))).sort((a, b) => a.date.localeCompare(b.date));
  if (!valid.length) throw new Error("Período sem dados");
  document.title = title + " · Observatório Econômico do Brasil";
  const plot = make("div", { className: "chart" });
  plot.setAttribute("role", "img");
  plot.setAttribute("aria-label", "Gráfico · " + title + ". " + series.map(s => {
    const last = s.rows.findLast(r => finite(r[s.metric]));
    return last ? `${s.name} em ${label(last)}: ${last[s.metric].toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${s.unit}` : "";
  }).filter(Boolean).join(". "));
  const caption = [source, label(valid[0]) + " a " + label(valid.at(-1)), methodologyBreak && "Linha tracejada: " + methodologyBreak.label,
    target && valid.at(-1).date > target.start && target.label].filter(Boolean).join(" · ");
  main.replaceChildren(make("h1", { textContent: title }), plot, make("footer", {}, make("span", { textContent: caption }), site("Observatório Econômico do Brasil", link)));
  const resize = await drawLines(plot, series, units, { methodologyBreak, target, embedded: true });
  if (resize) new ResizeObserver(resize).observe(plot);
}

draw().catch(error => {
  console.error(error);
  main.replaceChildren(make("p", { className: "note", textContent: "Não foi possível abrir este gráfico. " }, site("Ver no Observatório Econômico do Brasil")));
});
