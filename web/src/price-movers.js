import { loadInflation } from "./inflation-detail.js";
import { finite } from "./model.js";

// "Mercado" é a comida para casa mais limpeza e higiene, pelos códigos do IBGE.
const scopes = [["market", "Mercado", /^(11|2104|6301)/], ["food", "Só comida em casa", /^11/], ["all", "Todos os produtos e serviços", /^\d/]];
const metrics = [["annual", "Em 12 meses"], ["ytd", "No ano"], ["monthly", "No mês"]];
const place = { monthly: 3, ytd: 4, annual: 5 };
// Abaixo deste peso na cesta, o item é pouco consumido e costuma oscilar muito.
export const commonWeight = 0.03;
const plain = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
// Cerveja, sorvete e outros aparecem duas vezes no IBGE: para casa e fora de casa (código 12).
export const cleanName = name => name.replace(/^\d+\./, "").replaceAll(" - ", " ") + (/^12\d+\./.test(name) ? " (fora de casa)" : "");

// Subitens do Brasil em um mês, do que mais subiu ao que mais caiu.
export function movers(dataset, date, scope, metric, common) {
  const pattern = scopes.find(([id]) => id === scope)[2];
  return dataset.rows.filter(r => r[0] === date && r[1] === "1" && dataset.categories[r[2]].level === 4)
    .map(r => ({ id: r[2], full: dataset.categories[r[2]].name, name: cleanName(dataset.categories[r[2]].name),
      change: r[place[metric]], monthly: r[3], ytd: r[4], annual: r[5], weight: r[6] }))
    .filter(r => pattern.test(r.full) && finite(r.change) && (!common || r.weight >= commonWeight))
    .sort((a, b) => b.change - a.change || a.name.localeCompare(b.name, "pt-BR"));
}

// Nome igual vem primeiro, depois os que começam com o texto e os que o contêm.
export function searchItems(items, text) {
  const wanted = plain(text), rank = r => { const name = plain(r.name); return name === wanted ? 0 : name.startsWith(wanted) ? 1 : name.includes(wanted) ? 2 : 3; };
  return wanted ? items.map(r => [rank(r), r]).filter(([n]) => n < 3).sort((a, b) => a[0] - b[0] || b[1].weight - a[1].weight).map(([, r]) => r) : [];
}

// Variação acumulada desde o primeiro mês da base, para o item e para o índice geral.
export function accumulated(dataset, id, until) {
  const rows = dataset.rows.filter(r => r[1] === "1" && r[2] === id && r[0] <= until).sort((a, b) => a[0].localeCompare(b[0]));
  let factor = 1;
  return rows.every(r => finite(r[3])) ? rows.map(r => ({ date: r[0], value: 100 * ((factor *= 1 + r[3] / 100) - 1) })) : [];
}

const ready = new Map();
export function renderMovers(ui) {
  const { main, data, el, select, state, message, note, render } = ui, files = data.inflation_files;
  const known = ["7060", "7062"].filter(id => files?.[id]);
  if (!known.length) return void main.append(message("Os preços por produto aguardam uma coleta validada do IBGE."));
  const controls = el("div", { class: "filters" }, select("movers-scope", "O que comparar", scopes, "market"),
    select("movers-metric", "Período", metrics, "annual"), select("movers-index", "Índice", known.map(id => [id, id === "7062" ? "IPCA-15 (prévia)" : "IPCA"]), known[0]));
  main.append(controls);
  const file = files[state["movers-index"]], dataset = ready.get(file.file);
  if (dataset) return show(ui, controls, dataset);
  const loading = note("Carregando os preços do IBGE…");
  main.append(loading);
  loadInflation(file).then(loaded => { ready.set(file.file, loaded); if (loading.isConnected) render(); })
    .catch(() => { if (loading.isConnected) loading.replaceWith(message("Não foi possível carregar os preços por produto. Confira a conexão.", "error"), el("button", { type: "button", onclick: render }, "Tentar novamente")); });
}

function show({ main, el, note, select, textInput, state, metric, table, details, number, month, download, message, charts, colors, collectionDate }, controls, dataset) {
  const dates = [...new Set(dataset.rows.filter(r => r[1] === "1").map(r => r[0]))].sort().reverse();
  controls.append(select("movers-date", "Mês", dates.map(d => [d, month(d)]), dates[0]),
    select("movers-common", "Itens", [["common", "Mais consumidos"], ["every", "Todos"]], "common"));
  const date = state["movers-date"], scope = state["movers-scope"], measure = state["movers-metric"], common = state["movers-common"] === "common";
  const items = movers(dataset, date, scope, measure, common), general = dataset.rows.find(r => r[0] === date && r[1] === "1" && dataset.categories[r[2]].level === 0);
  if (!items.length || !general) return void main.append(message("Não há dados para esta seleção. Escolha outro mês."));
  const signed = v => finite(v) ? (v > 0 ? "+" : "") + number(v) : "—", when = { annual: "em 12 meses", ytd: "no ano", monthly: "no mês" }[measure];
  const up = items.filter(r => r.change > 0), down = items.filter(r => r.change < 0).reverse(), top = items[0], bottom = items.at(-1);
  const list = rows => table(rows.slice(0, 10).map(r => ({ ...r, ten: 10 * (1 + r.change / 100) })), [["name", "Produto"], ["change", "Variação (%)", signed], ["ten", "R$ 10 viraram (R$)", number]]);
  const place = scope === "all" ? "" : scope === "food" ? " na comida em casa" : " no mercado";
  main.append(el("h3", {}, "O que mais subiu e caiu" + place + " · " + month(date)),
    el("div", { class: "kpis" }, metric(top.change > 0 ? "Maior alta" : "Menor queda", signed(top.change) + "%", top.name), metric(bottom.change < 0 ? "Maior queda" : "Menor alta", signed(bottom.change) + "%", bottom.name),
      metric("Itens que subiram", number(100 * up.length / items.length, 0) + "%", up.length + " de " + items.length + " · " + dataset.name + ": " + signed(general[{ monthly: 3, ytd: 4, annual: 5 }[measure]]) + "%")),
    el("div", { class: "movers" }, el("section", { class: "jobs-table" }, el("h4", {}, "Maiores altas " + when), up.length ? list(up) : note("Nenhum item subiu.")),
      el("section", { class: "jobs-table" }, el("h4", {}, "Maiores quedas " + when), down.length ? list(down) : note("Nenhum item caiu."))),
    note("A última coluna mostra quanto passou a custar o que custava R$ 10,00 no início do período. São médias do país. O preço perto de você pode ter mudado de outro jeito."));

  // A procura vale para todos os itens, mesmo os menos consumidos.
  const everything = movers(dataset, date, "all", measure, false), field = textInput("movers-item", "Procurar um produto ou serviço", "");
  Object.assign(field.querySelector("input"), { autocomplete: "off", maxLength: 60, placeholder: "Exemplo: arroz" });
  field.querySelector("input").setAttribute("list", "movers-items");
  const names = el("datalist", { id: "movers-items" }, [...everything].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")).map(r => el("option", { value: r.name })));
  const typed = state["movers-item"].trim(), found = searchItems(everything, typed), chosen = typed ? found[0] : top;
  main.append(el("h3", {}, "Histórico de um item"), el("div", { class: "filters" }, field, names));
  if (!chosen) main.append(message("Nenhum item com esse nome. Tente outra palavra, como carne, leite ou gasolina."));
  else {
    const rows = accumulated(dataset, chosen.id, date), all = new Map(accumulated(dataset, general[2], date).map(r => [r.date, r.value]));
    if (found.length > 1) main.append(el("div", { class: "jobs-table" }, table(found.slice(0, 5), [["name", "Item encontrado"], ["monthly", "No mês (%)", signed], ["ytd", "No ano (%)", signed], ["annual", "Em 12 meses (%)", signed]])),
      ...(found.length > 5 ? [note("Há mais " + (found.length - 5) + ". Escreva mais letras para achar o seu.")] : []));
    if (rows.length > 1) {
      const lines = rows.map(r => ({ date: r.date, item: r.value, general: all.get(r.date) })), period = month(rows[0].date) + " a " + month(date), title = chosen.name + " e a inflação";
      const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
      main.append(el("section", { class: "chart-wrap" }, el("h3", {}, title), plot, note("IBGE/SIDRA " + dataset.table + " · Variação acumulada de " + period + " · %"),
        details("Ver mês a mês", table([...lines].reverse(), [["date", "Mês", month], ["item", chosen.name + " (%)", signed], ["general", dataset.name + " (%)", signed]]))));
      charts().then(c => c.drawLines(plot, [[chosen.name, "item"], [dataset.name, "general"]].map(([name, field], i) => ({ name, color: colors[i], unit: "%", metric: field, rows: lines })), ["%"], {
        title, source: "IBGE/SIDRA " + dataset.table, period, asOf: collectionDate(dataset.created_at) })).catch(() => {
        if (plot.isConnected) plot.replaceChildren(message("O gráfico não carregou. Consulte os números em tabela.", "error"));
      });
    } else main.append(note(chosen.name + ": " + signed(chosen.change) + "% " + when + ". Não há histórico completo para o gráfico."));
  }

  const headers = { date: "Mês", index: "Índice", item: "Item", monthly_pct: "No mês (%)", ytd_pct: "No ano (%)", annual_pct: "Em 12 meses (%)", weight_pct: "Peso na cesta (%)", source: "Fonte", collected_at: "Coleta" };
  const panel = details("Detalhes técnicos",
    note("São os subitens do " + dataset.name + ", o nível mais detalhado que o IBGE publica. Mercado reúne alimentação no domicílio, artigos de limpeza e higiene pessoal."),
    note("“Mais consumidos” deixa só os itens com peso de pelo menos " + number(commonWeight) + "% na cesta do IBGE. Os outros são pouco comprados e costumam variar muito. Todos entram em “Todos” e na procura."),
    note("O IPCA-15 é a prévia: usa a mesma cesta, com preços coletados da metade do mês anterior à metade do mês, e sai antes. Verduras, frutas e legumes sobem e caem com a safra. Compare em 12 meses para evitar esse efeito."),
    note("Coleta em " + collectionDate(dataset.created_at).split("-").reverse().join("/") + ". Para ver outras cidades, abra Índices de inflação e escolha Regiões e subitens."),
    el("div", { class: "actions" }, el("a", { href: dataset.source_url, target: "_blank", rel: "noopener" }, dataset.name + " no IBGE")));
  panel.className = "technical-details";
  main.append(download("Baixar itens desta seleção · CSV", items.map(r => ({ date, index: dataset.name, item: r.name, monthly_pct: r.monthly, ytd_pct: r.ytd, annual_pct: r.annual, weight_pct: r.weight,
    source: "IBGE/SIDRA " + dataset.table, collected_at: dataset.created_at })), "precos-por-produto-" + date.slice(0, 7) + ".csv", undefined, key => headers[key]), panel);
}
