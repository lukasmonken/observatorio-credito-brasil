import { averagesTable } from "./period-averages.js";
const sourceURL = code => "https://api.bcb.gov.br/dados/serie/bcdata.sgs." + code + "/dados?formato=json";
const press = "https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/estatisticas-trabalho/novo-caged";

// Saldo é a diferença entre dois estoques: vagas abertas menos vagas fechadas no intervalo.
export function balances({ dates, series }, code, i) {
  const stock = series[code], since = back => i - back >= 0 ? stock[i] - stock[i - back] : null;
  return { date: dates[i], stock: stock[i], month: since(1), year: since(Number(dates[i].slice(5, 7))), twelve: since(12) };
}

export function renderJobs({ main, data, el, note, select, state, metric, table, details,
  number, month, download, message, charts, colors, collectionDate }) {
  const dataset = data.jobs, { dates, total, sectors, activities } = dataset;
  main.append(el("div", { class: "filters" },
    select("jobs-date", "Referência", dates.slice(1).reverse().map(d => [d, month(d)]))));
  const i = dates.indexOf(state["jobs-date"]), all = balances(dataset, total, i);
  const before = i >= 12 ? balances(dataset, total, i - 12) : {};
  const whole = value => number(value, 0);
  const signed = value => value == null ? "—" : (value > 0 ? "+" : "") + whole(value);
  const compared = value => value == null ? "" : "Um ano antes: " + signed(value);
  const rows = items => items.map(item => ({ name: item.name, ...balances(dataset, item.code, i) }))
    .sort((a, b) => b.month - a.month);
  const columns = [["month", "No mês", signed], ["year", "No ano", signed], ["twelve", "Em 12 meses", signed],
    ["stock", "Empregos", whole]];
  const toDate = dates[i].slice(5, 7) === "01" ? "janeiro" : "janeiro a " +
    new Date(dates[i]).toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });

  main.append(el("h3", {}, "Empregos com carteira assinada · " + month(dates[i])),
    el("div", { class: "kpis" },
      metric("Saldo de vagas no mês", signed(all.month), compared(before.month)),
      metric("Saldo no ano, de " + toDate, signed(all.year), compared(before.year)),
      metric("Total de empregos", number(all.stock / 1e6) + " milhões",
        all.twelve == null ? "" : signed(all.twelve) + " em 12 meses")),
    note("Saldo é o número de vagas abertas menos o de vagas fechadas. Os meses têm padrão próprio: dezembro costuma ser negativo. Para ver a tendência, compare com o mesmo mês do ano anterior ou use 12 meses."),
    el("div", { class: "jobs-table" },
      table(rows(sectors), [["name", "Setor"], ...columns]),
      details("Ver atividades dos serviços", table(rows(activities), [["name", "Atividade"], ...columns]),
        note("A fonte não traz todas as atividades de serviços. Por isso, a soma fica abaixo do setor."))));

  const options = [{ code: total, name: "Total" }, ...sectors, ...activities];
  main.append(el("div", { class: "filters" },
    select("jobs-sector", "Setor do histórico", options.map(o => [o.code, o.name])),
    select("jobs-metric", "Medida do histórico", [["twelve", "Saldo em 12 meses"], ["month", "Saldo no mês"], ["stock", "Total de empregos"]])));
  const item = options.find(o => String(o.code) === state["jobs-sector"]), key = state["jobs-metric"];
  const label = { twelve: "Saldo em 12 meses", month: "Saldo no mês", stock: "Total de empregos" }[key];
  const unit = key === "stock" ? "mil empregos" : "mil vagas";
  const history = dates.slice(0, i + 1).map((_, j) => balances(dataset, item.code, j)).filter(r => r[key] != null);
  const title = label + " · " + item.name;
  if (!history.length) main.append(message("Sem 12 meses anteriores nesta referência. Escolha um mês mais recente."));
  else {
    const period = month(history[0].date) + " a " + month(dates[i]);
    const source = "Novo Caged, BCB/SGS " + item.code;
    const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
    main.append(el("section", { class: "chart-wrap" }, el("h3", {}, title), plot, note(source + " · " + period + " · " + unit),
      details("Ver histórico em tabela", table([...history].reverse(),
        [["date", "Referência", month], [key, label, key === "stock" ? whole : signed]]))));
    charts().then(c => c.drawLines(plot, [{ name: item.name, color: colors[0], unit, metric: "value",
      rows: history.map(r => ({ date: r.date, value: r[key] / 1000 })) }], [unit], {
      title, source, period, asOf: collectionDate(dataset.collected_at),
    })).catch(() => {
      if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico em tabela.", "error"));
    });
  }
  main.append(averagesTable({ el, note, table, number }, [{ code: total, name: "Total" }, ...sectors].map(o => ({ name: o.name, values: dates.slice(0, i + 1).map((_, j) => balances(dataset, o.code, j).month) })),
    { period: month(dates[i]), first: "Saldo de vagas por mês", format: signed, text: "Saldo médio de vagas por mês. A média de 12 meses reduz o efeito das épocas do ano." }));

  const headers = { date: "Competência", level: "Nível", name: "Setor", stock: "Empregos", month: "Saldo no mês",
    year: "Saldo no ano", twelve: "Saldo em 12 meses", sgs: "SGS", source: "Fonte", collected_at: "Coleta" };
  const level = o => o.code === total ? "Total" : sectors.includes(o) ? "Setor" : "Atividade de serviços";
  const exported = dates.slice(0, i + 1).flatMap((date, j) => options.map(o => {
    const r = balances(dataset, o.code, j);
    return { date, level: level(o), name: o.name, stock: r.stock, month: r.month, year: r.year, twelve: r.twelve,
      sgs: o.code, source: "Ministério do Trabalho e Emprego, Novo Caged, via BCB/SGS", collected_at: dataset.collected_at };
  }));
  const panel = details("Detalhes técnicos",
    note("A fonte informa o total de empregos no fim de cada mês, sem ajuste sazonal. O site calcula o saldo pela diferença entre dois meses. Admissões e desligamentos separados não fazem parte dessa fonte."),
    note("Os meses anteriores são revisados quando as empresas enviam informações fora do prazo. Por isso, o saldo de um mês pode mudar e diferir do valor anunciado na divulgação."),
    note("O histórico começa em janeiro de 2020, com o Novo Caged. Os dados anteriores usam outra forma de coleta. O Novo Caged cobre só o emprego com carteira assinada. A desocupação desta página vem do IBGE e inclui o trabalho informal."),
    note("Alguns empregos não têm setor identificado na fonte. A diferença entre o total e a soma dos setores é de poucos empregos. Coleta em " +
      collectionDate(dataset.collected_at).split("-").reverse().join("/") + "."),
    el("div", { class: "actions" },
      el("a", { href: sourceURL(item.code), target: "_blank", rel: "noopener" }, item.name + " · SGS " + item.code),
      el("a", { href: press, target: "_blank", rel: "noopener" }, "Novo Caged no Ministério do Trabalho")));
  panel.className = "technical-details";
  main.append(download("Baixar empregos por setor · CSV", exported,
    "empregos-formais-" + dates[i].slice(0, 7) + ".csv", undefined, k => headers[k]), panel);
}
