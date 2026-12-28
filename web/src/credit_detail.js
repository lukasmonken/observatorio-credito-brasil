import { accountingChange } from "./credit-context.js";
import { averagesTable } from "./period-averages.js";
import { shareHash } from "./share.js";

const measures = {
  rate: ["Juros", "% a.a."],
  balance: ["Saldo", "R$ milhões"],
  share: ["Participação no crédito livre", "%"],
  default: ["Inadimplência", "%"],
  term: ["Prazo médio das concessões", "meses"],
};
const sourceURL = code => "https://api.bcb.gov.br/dados/serie/bcdata.sgs." + code + "/dados?formato=json";

// Taxa mensal que, composta por 12 meses, resulta na taxa anual.
export const monthlyRate = annual => 100 * ((1 + annual / 100) ** (1 / 12) - 1);

function observation({ dates, series, totals }, item, i) {
  const balance = series[item.balance][i], total = series[totals[item.segment]][i];
  return {
    date: dates[i], name: item.name, balance, total,
    share: total > 0 && balance >= 0 && balance <= total ? 100 * balance / total : null,
    default: series[item.default][i], term: item.term ? series[item.term][i] : null,
    rate: series[item.rate][i],
  };
}

function exportHistory(detail, items, dates, download) {
  const headers = {
    date: "Competência", segment: "Segmento", name: "Modalidade", resources: "Recursos",
    balance_million_brl: "Saldo (R$ milhões)", total_million_brl: "Total livre do segmento (R$ milhões)",
    share_pct: "Participação no segmento livre (%)", default_pct: "Inadimplência (%)",
    term_months: "Prazo médio das concessões (meses)", rate_pct_year: "Juros (% a.a.)",
    rate_pct_month: "Juros, equivalente mensal (% a.m.)", balance_sgs: "SGS saldo",
    total_sgs: "SGS total livre", default_sgs: "SGS inadimplência", term_sgs: "SGS prazo", rate_sgs: "SGS juros",
    source: "Fonte", source_url: "URL do saldo", collected_at: "Coleta",
  };
  const rows = dates.flatMap((date, i) => items.map(item => {
    const r = observation(detail, item, i);
    return {
      date, segment: item.segment, name: r.name, resources: "Livres",
      balance_million_brl: r.balance, total_million_brl: r.total, share_pct: r.share,
      default_pct: r.default, term_months: r.term,
      rate_pct_year: r.rate, rate_pct_month: monthlyRate(r.rate), balance_sgs: item.balance,
      total_sgs: detail.totals[item.segment], default_sgs: item.default, term_sgs: item.term, rate_sgs: item.rate,
      source: "BCB/SGS", source_url: sourceURL(item.balance), collected_at: detail.collected_at,
    };
  }));
  return download("Baixar histórico do segmento · CSV", rows,
    "credito-livre-" + items[0].segment + "-" + dates.at(-1).slice(0, 7) + ".csv", undefined, key => headers[key]);
}

// Da maior para a menor taxa. O comprimento parte de zero e o valor fica sempre escrito.
function ranking({ el, number }, detail, items, i) {
  const rows = items.map(item => ({ item, ...observation(detail, item, i) })).sort((a, b) => b.rate - a.rate);
  const signed = value => (value > 0 ? "+" : "") + number(value);
  return el("ol", { class: "rate-ranking" }, rows.map(({ item, name, rate }) => {
    const bar = el("span", { class: "rate-bar", "aria-hidden": "true" });
    bar.style.setProperty("--size", (100 * rate / rows[0].rate) + "%");
    return el("li", {}, el("span", {}, name), el("strong", {}, number(rate) + "% a.a."), bar,
      el("small", {}, number(monthlyRate(rate)) + "% a.m." + (i >= 12
        ? " · " + signed(rate - detail.series[item.rate][i - 12]) + " p.p. em 12 meses" : "")));
  }));
}

export function renderCreditDetail({ main, data, el, note, select, state, table, details,
  number, month, download, message, charts, colors, collectionDate }) {
  const detail = data.credit_detail;
  if (!detail?.dates?.length) {
    main.append(message("As modalidades de crédito livre estão indisponíveis nesta coleta."));
    return;
  }
  main.append(el("div", { class: "filters" },
    select("detail-segment", "Segmento", [["PF", "Pessoas físicas"], ["PJ", "Pessoas jurídicas"]], "PF"),
    select("detail-date", "Referência", [...detail.dates].reverse().map(d => [d, month(d)]))));
  const segment = state["detail-segment"];
  const items = detail.modalities.filter(m => m.segment === segment);
  const dates = detail.dates.slice(0, detail.dates.indexOf(state["detail-date"]) + 1);
  const owner = segment === "PF" ? "pessoas físicas" : "empresas";
  main.append(el("section", { class: "chart-wrap" },
    el("h3", {}, "Juros por modalidade · " + owner + " · " + month(dates.at(-1))),
    ranking({ el, number }, detail, items, dates.length - 1),
    note("Média das taxas das novas operações do mês, ponderada pelo valor. Não é uma oferta: cada banco e cada cliente tem a sua taxa. A taxa mensal é equivalente à anual, com juros compostos."),
    items.some(item => item.name.startsWith("Cartão")) && segment === "PF"
      ? note("A taxa anual do cartão supõe a dívida rolada por 12 meses. Desde janeiro de 2024, os juros e encargos do rotativo e do parcelado não podem passar do valor original da dívida.") : null));
  main.append(note("A participação usa apenas o crédito livre " + segment + " do mês. As modalidades selecionadas cobrem parte desse total."),
    table(items.map(item => observation(detail, item, dates.length - 1)), [
      ["name", "Modalidade"], ["balance", "Saldo (R$ milhões)", number],
      ["share", "Participação (%)", number], ["default", "Inadimplência (%)", number],
      ["term", "Prazo médio (meses)", number],
    ]),
    note("O prazo considera as novas concessões. Um traço indica que o recorte não oferece essa série."),
    el("div", { class: "filters" },
      select("detail-modality", "Modalidade do histórico", items.map(m => [m.balance, m.name])),
      select("detail-metric", "Medida do histórico", Object.entries(measures).map(([key, [label]]) => [key, label]))));

  const item = items.find(m => m.balance === Number(state["detail-modality"]));
  const key = state["detail-metric"], [label, unit] = measures[key];
  const codes = key === "share" ? [item.balance, detail.totals[segment]] : [item[key]];
  const title = label + " · " + item.name + " (" + segment + ")";
  if (key === "term" && !item.term) {
    main.append(message("Prazo indisponível para " + item.name + ". Escolha outra modalidade ou medida."));
  } else {
    const history = dates.map((_, i) => observation(detail, item, i));
    const period = month(dates[0]) + " a " + month(dates.at(-1));
    const source = "BCB/SGS " + codes.join(" e ");
    const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
    const panel = el("section", { class: "chart-wrap" }, el("h3", {}, title), plot,
      note(source + " · " + period + " · " + unit));
    const marker = key === "default" && dates.at(-1) >= accountingChange.date ? accountingChange : undefined;
    if (marker) panel.append(el("a", { class: "methodology-break", href: marker.source, target: "_blank", rel: "noopener" },
      marker.label + " · A comparação da inadimplência entre períodos requer cautela."));
    panel.append(details("Ver histórico em tabela", table([...history].reverse(),
      [["date", "Referência", month], [key, label + " (" + unit + ")", number]])));
    main.append(panel);
    const line = { name: item.name, color: colors[0], unit, metric: key, rows: history, methodologyBreak: !!marker };
    charts().then(c => c.drawLines(plot, [line], [unit], {
      title, source, period, asOf: collectionDate(detail.collected_at), methodologyBreak: marker,
    })).catch(() => {
      if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico em tabela.", "error"));
    });
  }
  main.append(averagesTable({ el, note, table, number }, items.map(item => ({ name: item.name, values: detail.series[item.rate].slice(0, dates.length), yearly: true })),
    { period: month(dates.at(-1)), first: "Juros (% a.a.)", text: "A média é feita com a taxa ao mês e depois convertida ao ano." }));
  const total = detail.totals[segment];
  const sourceLinks = [["Saldo", item.balance], ["Total livre", total], ["Inadimplência", item.default], ["Prazo", item.term], ["Juros", item.rate]]
    .filter(([, code]) => code).map(([name, code]) =>
      el("a", { href: sourceURL(code), target: "_blank", rel: "noopener" }, name + " · SGS " + code));
  const panel = details("Detalhes técnicos",
    note("Participação = 100 × saldo nominal da modalidade no fim do mês / saldo livre " + segment +
      " desse mês (SGS " + total + "). Recursos direcionados ficam fora. O cartão à vista não integra as duas linhas de cartão exibidas."),
    note("A inadimplência mede a parcela da carteira da modalidade com ao menos uma prestação em atraso superior a 90 dias. O prazo mede a duração média das novas operações em meses. Os juros são a taxa média anual das novas operações, ponderada pelo valor das concessões."),
    note("O CSV traz todas as modalidades de " + segment + " até a referência escolhida. A coleta de " +
      collectionDate(detail.collected_at).split("-").reverse().join("/") + " é independente do catálogo principal."),
    el("h4", {}, "Séries de " + item.name + " · " + segment), el("div", { class: "actions" }, sourceLinks),
    el("h4", {}, "No Explorador"), el("div", { class: "actions" },
      [[20622, "Crédito em relação ao PIB"], [25351, "Indicador de Custo do Crédito"]].map(([code, name]) =>
        el("a", { href: shareHash("explorer", { "explorer-code": String(code), "explorer-metric": "original" }) }, name))));
  panel.className = "technical-details";
  main.append(exportHistory(detail, items, dates, download), panel);
}
