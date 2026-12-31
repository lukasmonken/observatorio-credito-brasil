// Página do boletim: escolha da edição, resumo e o PDF gerado na publicação.
import { bulletinFile, bulletinNotes, buildBulletin, completeFile, editions, indexRows, monthName } from "./bulletin-data.js";

const cache = new WeakMap();
export function renderBulletin(main, data, { el, select, state, note, details, table }) {
  const months = editions(data.rows);
  main.append(el("div", { class: "filters" }, select("bulletin-month", "Edição", months.map(m => [m, m.slice(5, 7) + "/" + m.slice(0, 4)]), months[0])));
  if (!cache.has(data.rows)) cache.set(data.rows, indexRows(data.rows));
  const names = new Map(data.catalog.map(s => [s.code, s.name.replace(/^IPCA · /, "")]));
  const bulletin = buildBulletin(cache.get(data.rows), state["bulletin-month"]), file = bulletinFile(bulletin.edition), complete = completeFile(bulletin.edition);
  const find = (code, metric) => bulletin.groups.flatMap(g => g.rows).find(r => r.code === code && r.metric === metric);
  const card = row => el("div", { class: "kpi" }, el("div", { class: "label" }, row.label), el("div", { class: "value" }, row.value),
    el("small", {}, row.reference + " · Um ano antes: " + row.year));
  main.append(el("h3", {}, "Boletim de " + monthName(bulletin.edition)),
    el("div", { class: "kpis" }, card(find(433, "inflation12")), card(find(432, "original")), card(find(24369, "original")), card(find(21084, "original"))),
    el("div", { class: "actions" }, el("a", { class: "button", href: "./" + file, download: file.split("/")[1] }, "Baixar boletim · PDF"),
      el("a", { class: "button", href: "./" + complete, download: complete.split("/")[1] }, "Baixar boletim completo · PDF")),
    note("O boletim tem duas páginas com os principais números. O completo reúne capa, sumário e os boletins de todos os temas. Uma edição nova aparece quando sai o IPCA do mês."),
    // O hífen invisível divide a palavra no celular.
    details("Ver todos os números",
      bulletin.groups.map(group => el("section", { class: "compare-table bulletin-group bulletin-summary" }, el("h4", {}, group.name),
        table(group.rows, [["label", "Indicador"], ["reference", "Refe\u00adrência", v => v.replace(" ", "\u00a0")], ["value", "Último"], ["previous", "Ante\u00adrior"], ["year", "Um ano antes"]]))),
      el("section", { class: "compare-table bulletin-group bulletin-summary" }, el("h4", {}, "Grupos do IPCA"),
        table(bulletin.inflation.map(r => ({ ...r, name: names.get(r.code) })), [["name", "Grupo"], ["month", "No mês"], ["annual", "Em 12 meses"]]))),
    ...bulletinNotes.map(text => note(text)));
}
