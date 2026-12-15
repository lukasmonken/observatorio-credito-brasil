import { colors, monthDate, monthNumber, periodRows } from "./model.js";
import { shareHash } from "./share.js";

export const focusSource = "https://dadosabertos.bcb.gov.br/dataset/expectativas-mercado";
const methodURL = "https://github.com/lukasmonken/observatorio-credito-brasil/blob/main/docs/juro-real-focus.md";
const source = "Observatório Brasil · Estimativa com dados do Focus e do Copom";
const labels = {
  real_rate: "Juro real ex-ante",
  nominal: "Juros nominais projetados",
  ipca: "IPCA projetado",
};
const day = value => value.split("-").reverse().join("/");
const yesNo = value => value ? "Sim" : "Não";

export function focusExport(rows, data) {
  return rows.map(({survey_date, window_start, window_end, real_rate, nominal, ipca,
    initial_target, business_days, estimated_calendar}) => ({
    survey_date, window_start, window_end, real_rate, nominal, ipca, initial_target, business_days,
    estimated_calendar: yesNo(estimated_calendar), focus_base: data.base,
    source, source_url: focusSource, collected_at: data.collected_at,
  }));
}

function inputs(row, ui) {
  const {el, note, number, month, table, details, download, link} = ui;
  const meetings = row.meetings.map(([meeting, decision, selic_forecast, estimated]) => ({
    survey_date: row.survey_date, meeting, decision, selic_forecast, estimated_calendar: yesNo(estimated),
  }));
  const prices = row.prices.map((monthly_ipca, i) => ({
    survey_date: row.survey_date, price_month: monthDate(monthNumber(row.window_start) + i), monthly_ipca,
  }));
  const priceTable = table(prices, [["price_month", "Mês", month],
    ["monthly_ipca", "IPCA mensal (%)", v => number(v, 4)]]);
  const meetTable = table(meetings, [["meeting", "Reunião"], ["decision", "Decisão", day],
    ["selic_forecast", "Selic (% a.a.)", v => number(v, 4)], ["estimated_calendar", "Data estimada"]]);
  const ratio = v => number(1 + v / 100, 6);
  return details("Como chegamos ao resultado",
    el("div", {class: "focus-inputs"},
      el("h4", {}, "Juro real pela equação de Fisher"),
      note("Dividimos o fator de juros nominais pelo fator de inflação para os mesmos 12 meses. Subtraímos 1 e multiplicamos por 100."),
      el("p", {class: "focus-equation"},
        `(${ratio(row.nominal)} ÷ ${ratio(row.ipca)} − 1) × 100 ≈ ${number(row.real_rate)}%`),
      note(`A meta Selic vigente em ${day(row.survey_date)} era ${number(row.initial_target)}% a.a. Cada mediana projetada passa a valer no dia útil seguinte à decisão. A taxa vigente em cada um dos ${row.business_days} dias úteis da janela é composta na base de 252 dias úteis por ano.`),
      note("O IPCA é o produto dos fatores das 12 medianas mensais. Pode diferir da mediana do IPCA acumulado que o Focus publica. Usamos a base de 30 dias para as duas séries."),
      note("Usamos a agenda do ano seguinte a partir de julho, ou de novembro para 2010 e 2011. Antes disso, estimamos as datas 52 semanas após cada reunião do ano da pesquisa. Revisões podem alterar o histórico."),
      el("div", {class: "grid2"},
        el("div", {}, el("h4", {}, "Trajetória da Selic"), meetTable,
          download("Baixar reuniões · CSV", meetings, "selic-focus-" + row.survey_date + ".csv")),
        el("div", {}, el("h4", {}, "Inflação mês a mês"), priceTable,
          download("Baixar IPCA mensal · CSV", prices, "ipca-focus-" + row.survey_date + ".csv"))),
      el("div", {class: "actions"}, link("Pesquisa Focus", focusSource),
        link("Histórico da Selic", "https://www.bcb.gov.br/controleinflacao/historicotaxasjuros"),
        link("Calendário do Copom", "https://www.bcb.gov.br/controleinflacao/copom"),
        link("Metodologia completa", methodURL))));
}

export function renderFocus(main, data, ui) {
  const {el, state, select, note, month, number, message, table, charts, details, download} = ui;
  if (!data?.rows?.length) {
    main.append(message("Estimativas do Focus indisponíveis nesta coleta."));
    return;
  }
  const all = data.rows;
  const options = rows => [...rows].reverse().map(r => [r.date, day(r.survey_date)]);
  const windowLabel = r => month(r.window_start) + " a " + month(r.window_end);
  const filters = el("div", {class: "filters focus-filters"},
    select("focus-reference", "Pesquisa de referência", options(all), all.at(-1).date));
  const ref = all.find(r => r.date === state["focus-reference"]);
  const earlier = all.filter(r => r.date < ref.date);
  if (earlier.length) {
    filters.append(select("focus-baseline", "Comparar com a pesquisa de", options(earlier), earlier.at(-1).date));
  }
  const baseline = earlier.find(r => r.date === state["focus-baseline"]);
  main.append(el("h3", {}, "Juro real esperado para os próximos 12 meses"),
    note("Estimativa do Observatório com as medianas do Focus para a Selic por reunião e o IPCA mensal. Cada pesquisa cobre os 12 meses completos seguintes."),
    filters,
    el("div", {class: "summary-range"}, el("span", {}, "Projeção de " + windowLabel(ref)),
      baseline ? el("small", {}, "Comparação com " + windowLabel(baseline)) : null));
  const cards = el("div", {class: "kpis summary-cards focus-cards"});
  for (const [key, label] of Object.entries(labels)) {
    const delta = baseline ? ref[key] - baseline[key] : null;
    const diff = delta == null ? "Sem pesquisa anterior" :
      (delta > 0 ? "+" : "") + number(delta) + " p.p. desde " + day(baseline.survey_date);
    cards.append(el("article", {class: "kpi"},
      el("h4", {class: "label"}, label),
      el("div", {class: "value"}, number(ref[key]) + "%"),
      el("small", {}, diff)));
  }
  main.append(cards);
  if (ref.estimated_calendar || baseline?.estimated_calendar)
    main.append(note("Há datas estimadas do Copom em pelo menos uma das janelas selecionadas. Confira a agenda na memória de cálculo de cada pesquisa."));
  main.append(inputs(ref, ui));

  const panel = el("section", {class: "chart-wrap focus-chart"});
  const dates = [...all].reverse().map(r => [r.date, month(r.date)]);
  panel.append(el("h3", {}, "Evolução das expectativas"),
    el("div", {class: "filters focus-filters"},
      select("focus-chart", "Indicadores do gráfico", [["real","Juro real ex-ante"],["all","Juro real, nominal e IPCA"]], "real"),
      select("focusstart", "Início do histórico", dates, (all.at(-60) || all[0]).date),
      select("focusend", "Fim do histórico", dates, all.at(-1).date)));
  main.append(panel);
  if (state.focusstart > state.focusend) {
    panel.append(message("O início do histórico deve ser anterior ou igual ao fim.", "alert"));
    return;
  }
  const rows = periodRows(all, state.focusstart, state.focusend);
  const caption = "Última pesquisa comum de cada mês. A referência mais recente pode mudar com novas respostas.";
  const full = {...state, focusstart: all[0].date, focusend: all.at(-1).date};
  panel.append(el("p", {class: "note"}, caption,
    rows.length === all.length ? null : el("a", {href: shareHash("credit",full)}, " Ver desde " + month(all[0].date))));
  const keys = state["focus-chart"] === "all" ? Object.keys(labels) : ["real_rate"];
  const title = keys.length === 1 ? "Juro real ex-ante · 12 meses" : "Juro real, juros nominais e IPCA · 12 meses";
  const period = month(rows[0].date) + "–" + month(rows.at(-1).date);
  const plot = el("div", {class: "chart", role: "group", "aria-label": title}, "Carregando gráfico…");
  const series = keys.map((metric, i) => ({
    name: labels[metric], metric, color: colors[i], unit: "%",
    rows: rows.map(r => ({date: r.date, [metric]: r[metric],
      reference_period: day(r.survey_date) + " · " + windowLabel(r)})),
  }));
  panel.append(plot, note(`${source} · ${period} · % acumulado em 12 meses`),
    details("Ver histórico em tabela", table([...rows].reverse(), [
      ["survey_date", "Pesquisa", day], ["window_start", "De", month], ["window_end", "Até", month],
      ["real_rate", "Juro real (%)", number], ["nominal", "Nominal (%)", number], ["ipca", "IPCA (%)", number],
      ["estimated_calendar", "Agenda estimada", yesNo],
    ])));
  charts().then(c => c.drawLines(plot, series, ["%"], {title, source, period, asOf: data.collected_at.slice(0,10)}))
    .catch(() => {
      if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico em tabela.", "error"));
    });
  main.append(download("Baixar histórico · CSV", focusExport(rows, data), "juro-real-focus.csv"),
    note("O CSV inclui as três projeções, as datas da pesquisa e da janela, a meta inicial e a indicação de agenda estimada."));
}
