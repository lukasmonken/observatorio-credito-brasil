// Curva de juros: a taxa de cada vencimento hoje, no fim do mês anterior e 12 meses antes.
import { colors, finite } from "./model.js";
import { rateBefore, titleName } from "./treasury-direct.js";

const DAY = 864e5, years = (from, to) => (Date.parse(to) - Date.parse(from)) / DAY / 365.25;
export const curveKinds = [["Tesouro Prefixado", "Prefixado"], ["Tesouro Prefixado com Juros Semestrais", "Prefixado com juros semestrais"],
  ["Tesouro IPCA+", "IPCA+"], ["Tesouro IPCA+ com Juros Semestrais", "IPCA+ com juros semestrais"]];
export const curveId = kind => kind.replace("Tesouro ", "").toLowerCase().replaceAll("+", "").replaceAll(" ", "_");

// Só entram taxas com mais de um ano até o vencimento. Assim, nenhum título que já venceu faz falta na curva de 12 meses antes.
export function yieldCurve(titles, kind, date) {
  const list = titles.filter(t => t.kind === kind).sort((a, b) => a.maturity.localeCompare(b.maturity));
  const at = back => {
    const month = rateBefore(list[0], date, back).month.slice(0, 7);
    const rows = list.flatMap(t => { const row = back ? t.history.find(r => r[0].startsWith(month)) : [date, t.buy_rate];
      return row && Date.parse(t.maturity) - Date.parse(row[0]) > 365 * DAY ? [{ title: t, date: row[0], maturity: t.maturity, rate: row[1] }] : []; });
    return { date: back ? rows[0]?.date ?? month + "-01" : date, rows };
  };
  return list.length ? [0, 1, 12].map(at) : [];
}

// Taxa por ano entre um vencimento e o seguinte, que faz os dois títulos renderem o mesmo no prazo mais longo.
export function forwards({ date, rows }) {
  return rows.map((r, i) => {
    const before = rows[i - 1], b = years(date, r.maturity);
    if (!before) return { from: null, to: r.maturity, rate: r.rate };
    const a = years(date, before.maturity);
    return { from: before.maturity, to: r.maturity, rate: 100 * (((1 + r.rate / 100) ** b / (1 + before.rate / 100) ** a) ** (1 / (b - a)) - 1) };
  });
}

export function renderYieldCurve({ main, base, el, note, select, state, metric, table, details, number, message, charts, collectionDate, series }) {
  const day = d => d.split("-").reverse().join("/"), options = curveKinds.filter(([kind]) => yieldCurve(base.titles, kind, base.date)[0]?.rows.length > 1);
  if (!options.length) return;
  main.append(el("h3", {}, "Curva de juros"), el("div", { class: "filters" }, select("direct-curve", "Título", options.map(([kind, name]) => [curveId(kind), name]), curveId(options[0][0]))));
  const [kind, name] = options.find(([k]) => curveId(k) === state["direct-curve"]) ?? options[0], fixed = kind.startsWith("Tesouro Prefixado"), plain = kind === "Tesouro Prefixado";
  const curves = yieldCurve(base.titles, kind, base.date).filter((c, i) => !i || c.rows.length > 1), [now] = curves, short = now.rows[0], long = now.rows.at(-1), gap = long.rate - short.rate;
  const selic = (series.get(432) || []).filter(r => finite(r.original)).at(-1), points = v => (v > 0 ? "+" : v < 0 ? "−" : "") + number(Math.abs(v));
  main.append(el("div", { class: "kpis" }, ...(fixed && selic ? [metric("Selic hoje", number(selic.original) + "%", "Meta do Banco Central")] : []),
    metric("Prazo mais curto", number(short.rate) + "%", "Vence em " + day(short.maturity)), metric("Prazo mais longo", number(long.rate) + "%", "Vence em " + day(long.maturity)),
    metric("Diferença", points(gap) + " p.p.", "Mais longo menos mais curto")));
  const unit = fixed ? "% a.a." : "% a.a. + IPCA", title = "Curva de juros · " + name, source = "Tesouro Nacional, Tesouro Direto", period = curves.map(c => day(c.date)).join(", ");
  const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
  const maturities = [...new Set(curves.flatMap(c => c.rows.map(r => r.maturity)))].sort();
  main.append(el("section", { class: "chart-wrap" }, plot,
    note(source + " · " + period + " · " + (fixed ? "% ao ano" : "% ao ano, além do IPCA")),
    note((fixed ? "Taxas abaixo da Selic de hoje indicam que o mercado conta com juros menores no futuro. Acima dela, com juros maiores." : "Mostra o ganho além da inflação que o mercado exige em cada prazo.")
      + " Não é uma previsão: a taxa também embute um prêmio pelo risco, que costuma crescer com o prazo."),
    details("Ver a curva em tabela", table(maturities.map(m => ({ maturity: day(m), ...Object.fromEntries(curves.map((c, i) => ["c" + i, c.rows.find(r => r.maturity === m)?.rate ?? null])) })),
      [["maturity", "Vencimento"], ...curves.map((c, i) => ["c" + i, day(c.date) + " (%)", number])]))));
  charts().then(c => c.drawLines(plot, curves.map((curve, i) => ({ name: day(curve.date), color: colors[i], unit, metric: "rate", markers: true,
    rows: curve.rows.map(r => ({ date: r.maturity, rate: r.rate, reference_period: titleName(r.title) })) })), [unit],
  { title, source, period, axisTitle: "Vencimento", embed: false, asOf: collectionDate(base.collected_at) }))
    .catch(() => { if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte a tabela.", "error")); });

  if (plain) {
    // Os mesmos vencimentos nas três datas, para que cada linha compare o mesmo período.
    const paths = curves.map(c => forwards({ ...c, rows: c.rows.filter(r => r.maturity >= short.maturity) })), year = d => d.slice(5, 7) + "/" + d.slice(0, 4);
    main.append(el("h3", {}, "Juros embutidos em cada período"), el("div", { class: "jobs-table" }, table(paths[0].map(r => ({
      span: r.from ? year(r.from) + " a " + year(r.to) : "Até " + year(r.to),
      ...Object.fromEntries(paths.map((p, i) => ["c" + i, p.find(x => x.to === r.to && (x.from === r.from || (!r.from && !x.from)))?.rate ?? null])) })),
    [["span", "Período"], ...curves.map((c, i) => ["c" + i, i ? year(c.date) + " (%)" : "Agora (%)", number])])),
    note("É a taxa por ano entre o vencimento de um título e o do seguinte. Mostra em que anos o mercado embute juros maiores ou menores. Inclui o mesmo prêmio pelo risco."));
  }
}
