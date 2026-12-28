// Endereço do gráfico incorporado. Só aceita séries, medida, período e tema: nenhum texto livre vem do endereço.
export const embedLimit = 12;
const month = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value || "") ? value + "-01" : undefined;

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

export function readEmbed(search) {
  const query = new URLSearchParams(search), text = query.get("series") || "";
  if (!/^\d{1,6}(\.\d{1,6})*$/.test(text)) return null;
  const codes = [...new Set(text.split(".").map(Number))], metric = query.get("medida") || "original", years = Number(query.get("anos"));
  if (codes.length > embedLimit || !/^[a-z0-9_]{1,20}$/.test(metric)) return null;
  return { codes, metric, start: month(query.get("inicio")), end: month(query.get("fim")),
    years: Number.isInteger(years) && years > 0 && years <= 50 ? years : undefined, theme: query.get("tema") === "escuro" ? "dark" : "light" };
}

export function embedPeriod(dates, { start, end, years }) {
  const last = dates.reduce((a, b) => a > b ? a : b);
  if (years) return { start: Number(last.slice(0, 4)) - years + last.slice(4), end: last };
  return { start: start || "0000", end: end || "9999" };
}

const escape = value => String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export const embedCode = (url, title) =>
  `<iframe src="${escape(url)}" title="${escape(title)}" width="100%" height="440" style="border:1px solid #d5dce8" loading="lazy"></iframe>`;
