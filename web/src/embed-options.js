// Endereço do gráfico incorporado. Só aceita séries, medida, período e tema: nenhum texto livre vem do endereço.
export const embedLimit = 12;
const month = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value || "") ? value + "-01" : undefined;

export function embedAddress(chart) {
  if (!chart.panel) return "embed.html?" + embedQuery(chart);
  const query = new URLSearchParams();
  if (chart.index) query.set("grafico", chart.index + 1);
  if (chart.years) query.set("anos", chart.years);
  if (chart.theme === "dark") query.set("tema", "escuro");
  return "embed.html" + (query.size ? "?" + query : "") + chart.panel;
}

export function embedQuery({ codes, metric, start, end, years, theme }) {
  const query = new URLSearchParams({ series: codes.join("."), medida: metric });
  if (years) query.set("anos", years);
  else {
    if (start) query.set("inicio", start.slice(0, 7));
    if (end) query.set("fim", end.slice(0, 7));
  }
  if (theme === "dark") query.set("tema", "escuro");
  return query.toString();
}

const yearsOf = query => {
  const years = Number(query.get("anos"));
  return Number.isInteger(years) && years > 0 && years <= 50 ? years : undefined;
};
const themeOf = query => query.get("tema") === "escuro" ? "dark" : "light";

export function readEmbed(search, hash = "") {
  const query = new URLSearchParams(search), text = query.get("series") || "";
  if (!query.has("series") && hash.length > 1) {
    const index = Number(query.get("grafico") || 1) - 1;
    return Number.isInteger(index) && index >= 0 && index < 10 ? { panel: hash, index, years: yearsOf(query), theme: themeOf(query) } : null;
  }
  if (!/^\d{1,6}(\.\d{1,6})*$/.test(text)) return null;
  const codes = [...new Set(text.split(".").map(Number))], metric = query.get("medida") || "original";
  if (codes.length > embedLimit || !/^[a-z0-9_]{1,20}$/.test(metric)) return null;
  return { codes, metric, start: month(query.get("inicio")), end: month(query.get("fim")),
    years: yearsOf(query), theme: themeOf(query) };
}

export function embedPeriod(dates, { start, end, years }) {
  const last = dates.reduce((a, b) => a > b ? a : b);
  if (years) return { start: Number(last.slice(0, 4)) - years + last.slice(4), end: last };
  return { start: start || "0000", end: end || "9999" };
}

const escape = value => String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export const embedCode = (url, title) =>
  `<iframe src="${escape(url)}" title="${escape(title)}" width="100%" height="440" style="border:1px solid #d5dce8" loading="lazy"></iframe>`;
