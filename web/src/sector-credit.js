import { finite, monthDate, monthNumber } from "./model.js";

const sourceURL = code => "https://api.bcb.gov.br/dados/serie/bcdata.sgs." + code + "/dados?formato=json";
const ruralPF = 20609;

// Séries de cada setor. "Demais serviços" e "Total" são somas feitas pelo site.
export function stocks({ dates, series, sectors }) {
  const sum = codes => dates.map((_, i) => codes.reduce((total, code) => total + series[code][i], 0));
  const out = new Map(sectors.map(s => [s.key, s.code ? series[s.code] : sum(s.activities.map(a => a.code))]));
  for (const { activities } of sectors) for (const { code } of activities) out.set(String(code), series[code]);
  out.set("total", dates.map((_, i) => sectors.reduce((total, s) => total + out.get(s.key)[i], 0)));
  return out;
}

// Inflação acumulada nos 12 meses encerrados no mês. Nulo se faltar algum mês.
export function yearInflation(ipca, date) {
  let factor = 1;
  for (let back = 0; back < 12; back++) {
    const rate = ipca.get(monthDate(monthNumber(date) - back));
    if (!finite(rate)) return null;
    factor *= 1 + rate / 100;
  }
  return factor;
}

export function reading(values, total, i, inflation) {
  const growth = i >= 12 ? values[i] / values[i - 12] : null;
  return { stock: values[i], share: 100 * values[i] / total[i], growth: growth && 100 * (growth - 1),
    real: growth && inflation ? 100 * (growth / inflation - 1) : null };
}

export function renderSectorCredit({ main, data, el, note, select, state, metric, table, details,
  number, month, download, message, charts, colors, series, collectionDate }) {
  const dataset = data.sector_credit, { dates, sectors } = dataset, values = stocks(dataset), total = values.get("total");
  const ipca = new Map((series.get(433) || []).map(r => [r.date, r.original]));
  const inflation = dates.map(date => yearInflation(ipca, date));
  const detailed = sectors.filter(s => s.activities.length);
  main.append(el("div", { class: "filters" },
    select("sector-date", "Referência", [...dates].reverse().map(d => [d, month(d)])),
    select("sector-group", "Abrir setor", detailed.map(s => [s.key, s.name]), "industry")));
  const i = dates.indexOf(state["sector-date"]), group = sectors.find(s => s.key === state["sector-group"]);
  const at = (key, j = i) => reading(values.get(key), total, j, inflation[j]);
  const one = value => number(value, 1), billions = value => number(value / 1000, 1);
  const signed = value => value == null ? "—" : (value > 0 ? "+" : "") + one(value);
  const all = at("total"), rows = sectors.map(s => ({ name: s.name, ...at(s.key) })).sort((a, b) => b.stock - a.stock);
  const largest = rows[0], fastest = i >= 12 ? rows.filter(r => r.name !== "Outros").sort((a, b) => b.growth - a.growth)[0] : null;
  const columns = [["stock", "Saldo (R$ bilhões)", billions], ["share", "Parte do total (%)", one], ["growth", "Em 12 meses (%)", signed],
    ["real", "Descontada a inflação (%)", signed]];
  const rural = series.get(ruralPF)?.find(r => r.date === dates[i])?.original;

  main.append(el("h3", {}, "Crédito a empresas e governos · " + month(dates[i])),
    el("div", { class: "kpis" },
      metric("Saldo total", "R$ " + number(all.stock / 1e6) + " trilhões", all.growth == null ? "" : signed(all.growth) + "% em 12 meses"),
      metric("Maior saldo", largest.name, one(largest.share) + "% do total"),
      metric("Maior alta em 12 meses", fastest ? fastest.name : "—", fastest ? signed(fastest.growth) + "%" : "Sem 12 meses anteriores")),
    note("Saldo é o total que falta pagar no fim do mês. Entram empresas e governos. Produtores rurais pessoas físicas ficam fora, por isso a agropecuária parece pequena." +
      (finite(rural) ? " O crédito rural deles somava R$ " + number(rural / 1000, 0) + " bilhões no mesmo mês." : "")),
    el("div", { class: "jobs-table" }, table(rows, [["name", "Setor"], ...columns])),
    el("h3", {}, "Atividades · " + group.name),
    el("div", { class: "jobs-table" }, table(group.activities.map(a => ({ name: a.name, ...at(String(a.code)) }))
      .sort((a, b) => b.stock - a.stock), [["name", "Atividade"], ...columns])));

  const options = [["total", "Total"], ...sectors.map(s => [s.key, s.name]),
    ...detailed.flatMap(s => s.activities.map(a => [String(a.code), s.name + " · " + a.name]))];
  const measures = { stock: ["Saldo", "R$ bilhões"], share: ["Parte do total", "%"], growth: ["Variação em 12 meses", "%"],
    real: ["Variação em 12 meses, descontada a inflação", "%"] };
  main.append(el("div", { class: "filters" }, select("sector-item", "Setor ou atividade do histórico", options, "total"),
    select("sector-metric", "Medida do histórico", Object.entries(measures).map(([key, [label]]) => [key, label]), "stock")));
  const key = state["sector-metric"], [label, unit] = measures[key], itemName = options.find(([id]) => id === state["sector-item"])[1];
  const scale = key === "stock" ? 1000 : 1;
  const history = dates.slice(0, i + 1).map((date, j) => ({ date, value: at(state["sector-item"], j)[key] }))
    .filter(r => r.value != null).map(r => ({ ...r, value: r.value / scale }));
  const title = label + " · " + itemName;
  if (!history.length) main.append(message("Sem 12 meses anteriores nesta referência. Escolha um mês mais recente."));
  else {
    const period = month(history[0].date) + " a " + month(dates[i]);
    const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
    main.append(el("section", { class: "chart-wrap" }, el("h3", {}, title), plot, note("Banco Central · " + period + " · " + unit),
      details("Ver histórico em tabela", table([...history].reverse(), [["date", "Referência", month], ["value", label + " (" + unit + ")", one]]))));
    charts().then(c => c.drawLines(plot, [{ name: itemName, color: colors[0], unit, metric: "value", rows: history }], [unit], {
      title, source: "Banco Central", period, asOf: collectionDate(dataset.collected_at),
    })).catch(() => {
      if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico em tabela.", "error"));
    });
  }

  const headers = { date: "Competência", sector: "Setor", activity: "Atividade", stock_brl_million: "Saldo (R$ milhões)", share_pct: "Parte do total (%)",
    growth_12m_pct: "Em 12 meses (%)", real_growth_12m_pct: "Em 12 meses, descontada a inflação (%)", sgs: "SGS", source: "Fonte", collected_at: "Coleta" };
  const lines = sectors.flatMap(s => [{ id: s.key, sector: s.name, activity: "", sgs: s.code ?? "Soma das atividades" },
    ...s.activities.map(a => ({ id: String(a.code), sector: s.name, activity: a.name, sgs: a.code }))]);
  const exported = () => dates.slice(0, i + 1).flatMap((date, j) => lines.map(({ id, sector, activity, sgs }) => {
    const r = at(id, j);
    return { date, sector, activity, stock_brl_million: r.stock, share_pct: r.share, growth_12m_pct: r.growth, real_growth_12m_pct: r.real,
      sgs, source: "Banco Central do Brasil", collected_at: dataset.collected_at };
  }));
  const chosen = lines.find(l => l.id === state["sector-item"])?.sgs;
  const panel = details("Detalhes técnicos",
    note("O Banco Central classifica cada operação pela atividade de quem tomou o crédito. As atividades somam o setor em todos os meses. O total desta página é a soma dos setores e pode diferir em até cerca de 1% do saldo de pessoas jurídicas em Juros e crédito."),
    note("Demais serviços é uma soma feita pelo site: serviços menos comércio, transportes e administração pública. Construção e energia, gás, água e esgoto fazem parte da indústria na classificação da fonte."),
    note("Uma mudança brusca pode vir de reclassificação de empresas entre atividades, e não de crédito novo. A fonte não identifica esses casos."),
    note("A variação descontada a inflação usa o IPCA de 12 meses. O histórico começa em fevereiro de 2012. Coleta em " +
      collectionDate(dataset.collected_at).split("-").reverse().join("/") + "."),
    el("div", { class: "actions" }, Number.isInteger(chosen)
      ? el("a", { href: sourceURL(chosen), target: "_blank", rel: "noopener" }, itemName + " · SGS " + chosen)
      : el("a", { href: "https://www.bcb.gov.br/estatisticas/estatisticasmonetariascredito", target: "_blank", rel: "noopener" }, "Estatísticas de crédito no Banco Central")));
  panel.className = "technical-details";
  main.append(download("Baixar crédito por atividade · CSV", exported(), "credito-por-atividade-" + dates[i].slice(0, 7) + ".csv", undefined, k => headers[k]), panel);
}
