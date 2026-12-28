import { monthlyRates } from "./calculator.js";
import { finite, monthDate, monthNumber } from "./model.js";

const deflators = [["188", "INPC"], ["433", "IPCA"], ["1635", "Preço dos alimentos"]];
const names = { 188: "INPC", 433: "IPCA", 1635: "IPCA de Alimentação e bebidas" };
const before = date => monthDate(monthNumber(date) - 1);

// Nível de preços no fim de cada mês, a partir do mês anterior à primeira taxa.
export function priceLevels(rates) {
  const levels = new Map(rates.length ? [[before(rates[0].date), 1]] : []);
  let level = 1;
  for (const { date, rate } of rates) levels.set(date, level *= 1 + rate / 100);
  return levels;
}

// Cada salário é comparado com os preços do fim do mês anterior, quando começou a valer.
// `end` define em reais de quando o resultado é mostrado.
export function realWages(dates, wages, levels, start, end) {
  const base = levels.get(before(end));
  return dates.map((date, i) => ({ date, wage: wages[i], real: wages[i] * base / levels.get(before(date)) }))
    .filter(r => r.date >= start && r.date <= end && finite(r.real));
}

// Um reajuste por linha: aumento, inflação desde o reajuste anterior e a diferença entre os dois.
export function wageRaises(dates, wages, levels) {
  const changes = dates.map((date, i) => ({ date, wage: wages[i], old: wages[i - 1] })).filter((r, i) => i && r.wage !== r.old);
  return changes.map((r, i) => {
    const raise = 100 * (r.wage / r.old - 1), from = i ? levels.get(before(changes[i - 1].date)) : undefined, to = levels.get(before(r.date));
    const inflation = finite(from) && finite(to) ? 100 * (to / from - 1) : null;
    return { date: r.date, wage: r.wage, raise, inflation, real: inflation === null ? null : 100 * ((1 + raise / 100) / (1 + inflation / 100) - 1) };
  });
}

function levelsOf(code, series) {
  const current = series.get(code) || [];
  if (code !== 1635) return priceLevels(monthlyRates(code, current));
  // Sem histórico anterior no site: usa os meses seguidos da própria coleta.
  const rates = [];
  for (const { date, original } of current) {
    if (!finite(original) || (rates.length && monthNumber(date) !== monthNumber(rates.at(-1).date) + 1)) break;
    rates.push({ date, rate: original });
  }
  return priceLevels(rates);
}

export function renderMinimumWage({ main, data, series, el, note, select, state, metric, table, details,
  number, month, download, message, charts, colors, collectionDate }) {
  const { dates, series: values, code, collected_at } = data.minimum_wage, wages = values[code];
  const controls = el("div", { class: "filters" }, select("wage-index", "Descontar", deflators, "188"));
  main.append(controls);
  const index = Number(state["wage-index"]), levels = levelsOf(index, series);
  const ready = dates.filter(d => levels.has(before(d)));
  if (ready.length < 2) return void main.append(message("Não há dados suficientes para esta comparação.", "alert"));
  const options = [...ready].reverse().map(d => [d, month(d)]);
  controls.append(select("wagestart", "De", options, ready[0]), select("wageend", "Até", options, ready.at(-1)));
  const start = state.wagestart, end = state.wageend;
  if (start >= end) return void main.append(message("Escolha o mês inicial antes do final.", "alert"));

  const rows = realWages(dates, wages, levels, start, end), first = rows[0], last = rows.at(-1);
  const gain = 100 * (last.real / first.real - 1), signed = v => v === null ? "—" : (v > 0 ? "+" : "") + number(v);
  const money = v => "R$\u00a0" + number(v), period = month(start) + " a " + month(end);
  const since = dates[wages.findLastIndex((w, i) => dates[i] <= end && w !== last.wage) + 1];
  const food = index === 1635;
  main.append(el("h3", {}, Math.abs(gain) < 0.005 ? "O salário mínimo acompanhou os preços" : "O salário mínimo " + (gain > 0 ? "ganhou" : "perdeu") + (food ? " poder de compra em alimentos" : " poder de compra")),
    el("div", { class: "kpis" },
      metric("Salário mínimo", money(last.wage), "Em vigor desde " + month(since)),
      metric((gain < 0 ? "Perda para " : "Ganho sobre ") + (food ? "os alimentos" : "a inflação"), signed(gain) + "%", period),
      metric(food ? "Se só seguisse os alimentos" : "Se só seguisse a inflação", money(first.real), "Era de " + money(first.wage) + " em " + month(start))),
    note("No período, o valor passou de " + money(first.wage) + " para " + money(last.wage) + ", alta de " + number(100 * (last.wage / first.wage - 1), 1) + "%. Os preços subiram " +
      number(100 * (first.real / first.wage - 1), 1) + "%, pelo " + names[index] + "."));

  const title = "Salário mínimo, sem o efeito dos preços", source = "Banco Central e IBGE";
  const plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
  main.append(el("section", { class: "chart-wrap" }, el("h3", {}, title), plot,
    note("BCB/SGS " + code + " e " + index + " · Valores de " + month(end) + ", descontado o " + names[index] + " · R$. A linha cai entre dois reajustes porque os preços sobem e o salário fica parado."),
    details("Ver mês a mês", table([...rows].reverse(), [["date", "Mês", month], ["wage", "Valor da época (R$)", number], ["real", "Corrigido (R$)", number]]))));
  charts().then(c => c.drawLines(plot, [["Em valores de " + month(end), "real"], ["Valor da época", "wage"]].map(([name, field], i) => ({
    name, color: colors[i], unit: "R$", metric: field, rows })), ["R$"], { title, source, period, asOf: collectionDate(collected_at) })).catch(() => {
    if (plot.isConnected) plot.replaceChildren(message("O gráfico não carregou. Consulte os números em tabela.", "error"));
  });

  const raises = wageRaises(dates, wages, levels).filter(r => r.date > start && r.date <= end).reverse();
  const columns = [["date", "Mês", month], ["wage", "Valor (R$)", number], ["raise", "Aumento (%)", signed], ["inflation", food ? "Alimentos (%)" : "Inflação (%)", number], ["real", "Ganho real (%)", signed]];
  if (raises.length) main.append(el("h3", {}, "Reajustes"), el("div", { class: "jobs-table" }, table(raises.slice(0, 5), columns)),
    ...(raises.length > 5 ? [el("div", { class: "jobs-table" }, details("Ver todos os " + raises.length + " reajustes", table(raises, columns)))] : []),
    note("A inflação de cada linha vai do reajuste anterior até o mês antes do novo."));

  const headers = { date: "Mês", nominal_brl: "Valor da época (R$)", real_brl: "Valor corrigido (R$)", base: "Em reais de", index: "Índice", source: "Fonte", collected_at: "Coleta" };
  const panel = details("Detalhes técnicos",
    note("Cada valor é corrigido do mês em que valia até " + month(end) + ". A conta usa os preços do fim do mês anterior ao do salário, porque é quando o novo valor começa a contar."),
    note("O INPC mede a inflação das famílias com renda de um a cinco salários mínimos. O IPCA é a inflação oficial. O preço dos alimentos é o grupo Alimentação e bebidas do IPCA, que inclui comer fora, e está disponível desde 2010 nesta página."),
    note("O valor é o do salário mínimo nacional, antes dos descontos. Alguns estados têm pisos maiores. Coleta em " + collectionDate(collected_at).split("-").reverse().join("/") + "."),
    el("div", { class: "actions" }, el("a", { href: "https://api.bcb.gov.br/dados/serie/bcdata.sgs." + code + "/dados?formato=json", target: "_blank", rel: "noopener" }, "Salário mínimo · SGS " + code)));
  panel.className = "technical-details";
  main.append(download("Baixar salário mínimo · CSV", rows.map(r => ({ date: r.date, nominal_brl: r.wage, real_brl: r.real, base: before(end), index: names[index], source: "BCB/SGS " + code + " e " + index, collected_at })),
    "salario-minimo.csv", undefined, key => headers[key]), panel);
}
