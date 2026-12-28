import "./style.css";
import { accountingChange, coversAccountingChange, inflationTarget } from "./credit-context.js";
import { embedPeriod, readEmbed } from "./embed-options.js";
import { colors, compareBase100, embedTitle, finite, periodRows, rebase } from "./model.js";
import { shareHash } from "./share.js";

const main = document.querySelector("main"), options = readEmbed(location.search);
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

async function draw() {
  if (!options) throw new Error("Endereço inválido");
  const { codes, metric } = options;
  const [items, { drawLines }] = await Promise.all([Promise.all(codes.map(load)), import("./charts.js")]);
  if (items.some(s => !s.metrics[metric])) throw new Error("Medida indisponível");
  const units = [...new Set(items.map(s => s.metrics[metric].unit))];
  if (units.length > 2) throw new Error("Mais de duas unidades");
  const all = items.flatMap(s => s.dates.map((date, i) => ({
    code: s.code, date, reference_period: s.periods[i], original: s.values.original[i], [metric]: s.values[metric === "base100" ? "original" : metric][i],
  })));
  const { start, end } = embedPeriod(all.filter(r => finite(r[metric])).map(r => r.date), options);
  let rows = periodRows(all, start, end);
  if (metric === "base100") rows = codes.length > 1 ? compareBase100(rows, codes).rows : rebase(rows);
  const dates = rows.filter(r => finite(r[metric])).map(r => r.date).sort();
  if (!dates.length) throw new Error("Período sem dados");
  const series = items.map((s, i) => ({ code: s.code, name: s.short_name || s.name, unit: s.metrics[metric].unit, metric,
    rows: rows.filter(r => r.code === s.code), color: colors[i % colors.length] }));
  for (const s of series) s.methodologyBreak = coversAccountingChange(s.code, s.rows, metric);
  const methodologyBreak = series.some(s => s.methodologyBreak) ? accountingChange : undefined;
  const target = metric === "inflation12" && codes.includes(433) ? inflationTarget : undefined;
  const title = embedTitle(items, items[0].metrics[metric][codes.length > 1 ? "group" : "label"]);
  document.title = title + " · Observatório Econômico do Brasil";
  const plot = make("div", { className: "chart" });
  plot.setAttribute("role", "img");
  plot.setAttribute("aria-label", "Gráfico · " + title + ". " + series.map(s => {
    const last = s.rows.findLast(r => finite(r[metric]));
    return last ? `${s.name} em ${last.reference_period}: ${last[metric].toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${s.unit}` : "";
  }).filter(Boolean).join(". "));
  const link = codes.length === 1 ? shareHash("explorer", { "explorer-code": String(codes[0]), "explorer-metric": metric }) : "";
  const source = [`Fonte: BCB/SGS ${codes.join(", ")}`, `${month(dates[0])}–${month(dates.at(-1))}`, methodologyBreak && "Linha tracejada: " + methodologyBreak.label,
    target && dates.at(-1) > target.start && target.label].filter(Boolean).join(" · ");
  main.replaceChildren(make("h1", { textContent: title }), plot, make("footer", {}, make("span", { textContent: source }), site("Observatório Econômico do Brasil", link)));
  const resize = await drawLines(plot, series, units, { methodologyBreak, target, embedded: true });
  if (resize) new ResizeObserver(resize).observe(plot);
}

draw().catch(error => {
  console.error(error);
  main.replaceChildren(make("p", { className: "note", textContent: "Não foi possível abrir este gráfico. " }, site("Ver no Observatório Econômico do Brasil")));
});
