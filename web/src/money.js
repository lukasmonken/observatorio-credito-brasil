import { colors, columnLabel, finite, monthDate, monthNumber, number, periodRows, readable } from "./model.js";
import { accounts } from "./treasury.js";

export const supportsMoney = spec => spec.unit === "R$ milhões" && spec.allowed_transforms.includes("real");

// Mesmo encadeamento de observatorio.transform.price_index. Interromper em caso
// de ausência, inclusive se um mês inteiro não aparecer no arquivo.
export function priceFactors(inflation, base) {
  const index = new Map();
  let factor = 1;
  for (const { date, original } of inflation) {
    if (date > base) break;
    if (index.size && !index.has(monthDate(monthNumber(date) - 1))) break;
    if (!finite(original) || original <= -100) break;
    factor *= 1 + original / 100;
    index.set(date, factor);
  }
  if (!index.has(base)) return new Map();
  return new Map([...index].map(([date, value]) => [date, index.get(base) / value]));
}

// Para crédito, o valor corrigido já vem validado na publicação. No Tesouro,
// deflacionar cada fluxo mensal separadamente, antes de calcular as variações.
export function moneyRows(raw, factors, field = "original") {
  const values = new Map();
  const rows = [];
  for (const row of raw) {
    const { date } = row;
    if (!factors.has(date)) continue;
    const nominal = finite(row[field]) ? row[field] : null;
    const corrected = field === "original" ? row.real : nominal * factors.get(date);
    const real = nominal !== null && finite(corrected) ? corrected : null;
    const prev = values.get(monthDate(monthNumber(date) - 12));
    const growth = (value, before) => finite(value) && before > 0 && value >= 0
      ? (value / before - 1) * 100 : null;
    const difference = (value, before) => finite(value) && finite(before) ? value - before : null;
    const item = {
      date, nominal, real,
      nominal_growth: field === "primary" ? null : growth(nominal, prev?.nominal),
      real_growth: field === "primary" ? null : growth(real, prev?.real),
      nominal_difference: difference(nominal, prev?.nominal), real_difference: difference(real, prev?.real),
    };
    values.set(date, item);
    rows.push(item);
  }
  return rows;
}

const headings = {
  nominal: "Nominal (R$ milhões)", real: "Real (R$ milhões do mês-base)",
  nominal_growth: "Variação nominal em 12 meses (%)", real_growth: "Variação real em 12 meses (%)",
  nominal_difference: "Diferença nominal em 12 meses (R$ milhões)",
  real_difference: "Diferença real em 12 meses (R$ milhões do mês-base)",
  price_source: "Fonte do IPCA", source_date: "Data da base de origem", series_key: "Identificador",
};
const modes = [["level", "Valores mensais"], ["growth", "Variação em 12 meses (%)"],
  ["difference", "Diferença em 12 meses (R$)"]];

export function renderMoney(main, data, ui) {
  const { el, state, series, select, periodShortcuts, month, note, message, charts, details, table, download, link } = ui;
  const base = data.manifest.price_base_month;
  const ipca = data.catalog.find(s => s.code === 433);
  const factors = priceFactors(series.get(433) || [], base);
  if (!base || !ipca || !factors.size) {
    main.append(message("A série do IPCA está incompleta. A comparação real está indisponível nesta publicação."));
    return;
  }
  const credit = data.catalog.filter(supportsMoney);
  const options = credit.map(s => [String(s.code), "Crédito · " + s.name]);
  if (data.treasury?.rows?.length)
    for (const [key, name] of Object.entries(accounts)) options.push([key, "Governo Central · " + name]);
  const controls = el("div", { class: "filters money-filters" }, select("money-code", "Indicador", options, "20539"));
  const id = state["money-code"];
  const spec = credit.find(s => String(s.code) === id);
  const all = spec ? moneyRows(series.get(spec.code), factors) : moneyRows(data.treasury.rows, factors, id);
  const title = options.find(([key]) => key === id)[1];
  main.append(controls);
  if (!all.length) {
    main.append(message("Não há meses em comum entre este indicador e o IPCA."));
    return;
  }
  const dates = [...all].reverse().map(r => [r.date, month(r.date)]);
  const choices = id === "primary" ? modes.filter(([mode]) => mode !== "growth") : modes;
  controls.append(
    select("money-metric", "Medida", choices, "level"),
    select("moneystart", "Início", dates, (all.at(-60) || all[0]).date),
    select("moneyend", "Fim", dates, all.at(-1).date),
    periodShortcuts("money", all.map(r => r.date)));
  if (state.moneystart > state.moneyend) {
    main.append(message("Escolha o início antes do fim ou no mesmo mês.", "alert"));
    return;
  }
  const rows = periodRows(all, state.moneystart, state.moneyend);
  const mode = state["money-metric"];
  const suffix = mode === "level" ? "" : "_" + mode;
  const keys = ["nominal" + suffix, "real" + suffix];
  const labels = ["Nominal", "Real · IPCA de " + month(base)];
  const unit = mode === "growth" ? "%" : "R$ milhões";
  const period = month(rows[0].date) + "–" + month(rows.at(-1).date);
  const source = spec ? "BCB/SGS " + id : "Tesouro Nacional · RTN · Tabela 1.1";
  const sourceUrl = spec ? spec.source_url : data.treasury.source_url;
  const origin = spec ? data.manifest.as_of : data.treasury.source_updated_at.slice(0, 10);
  const last = rows.at(-1);
  const format = v => !finite(v) ? "indisponível" : mode === "growth" ? number(v) + "%" : readable(v, "R$ milhões");
  const plot = el("div", { class: "chart", role: "group", "aria-label": title }, "Carregando gráfico…");
  const summary = el("p", { class: "chart-reading" }, month(last.date) + " · Nominal ",
    el("strong", {}, format(last[keys[0]])), " · Real ", el("strong", {}, format(last[keys[1]])));
  main.append(el("section", { class: "chart-wrap money-chart" }, el("h3", {}, title), summary,
    note("O nominal usa os preços de cada mês. O real usa o poder de compra de " + month(base) + ", pelo IPCA."),
    plot, note(source + " · IPCA do IBGE, SGS 433 · " + period)));
  const traces = keys.map((metric, i) => ({ name: labels[i], color: colors[i], metric, unit, rows }));
  charts().then(c => c.drawLines(plot, traces, [unit], {
    title, subtitle: modes.find(([key]) => key === mode)[1],
    source: source + " · IPCA/IBGE · Base " + month(base), period, asOf: origin,
  })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("O gráfico não carregou. Confira a tabela abaixo.", "error"));
  });
  const exported = rows.map(row => ({
    ...row, series_key: id, indicator: title, base_month: base, source, source_url: sourceUrl,
    price_source: ipca.source_url, source_date: origin, snapshot_id: data.manifest.snapshot_id,
  }));
  main.append(download("Baixar comparação · CSV", exported, "nominal-real-" + id + ".csv", undefined,
    key => headings[key] || columnLabel(key)),
    details("Ver histórico em tabela", table([...rows].reverse(), [
      ["date", "Mês", month], ...keys.map(key => [key, headings[key], number]),
    ])),
    details("Como interpretar os valores",
      note("O valor real é o nominal multiplicado pelo índice de preços do mês-base e dividido pelo índice do mês observado. O mês-base é fixo nesta publicação e independe dos filtros."),
      note("A comparação anual usa o mesmo mês do ano anterior, inclusive quando ele está fora do recorte. A diferença subtrai os valores. A variação percentual exige base positiva e valor final não negativo."),
      note("Apenas meses cobertos pelo IPCA entram na comparação. As lacunas ficam em branco. O CSV inclui as duas medidas e as variações anuais."),
      note(spec ? "Os saldos medem a carteira no fim do mês. As concessões medem novas operações no mês, sem ajuste sazonal."
        : "São fluxos mensais do Governo Central. O resultado primário pode mudar de sinal, por isso a comparação usa a diferença em reais."),
      el("div", { class: "actions" }, link(source, sourceUrl), link("IPCA mensal", ipca.source_url))));
}
