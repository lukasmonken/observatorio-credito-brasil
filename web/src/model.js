import exportColumns from "../../observatorio/export_columns.json" with { type: "json" };
export const eventLabels = {
  revision: "Revisão de valor",
  new_observation: "Nova referência",
  historical_fill: "Preenchimento histórico",
  new_series: "Série incluída",
};
export const colors = [
  "#1f4e96",
  "#c2620a",
  "#25a37e",
  "#89195f",
  "#8979e6",
  "#495704",
];
// Mesmos matizes, na mesma ordem, escolhidos para o fundo escuro.
export const darkColors = [
  "#5b93e6",
  "#cf7a2c",
  "#32ca9d",
  "#af4c9b",
  "#f7aafe",
  "#eac932",
];
// Gráficos e amostras das legendas usam a mesma cor em cada tema.
export function themeColor(color) {
  if (document.documentElement.dataset.theme !== "dark" || !/^#[0-9a-f]{6}$/i.test(color)) return color;
  const slot = colors.indexOf(color.toLowerCase());
  if (slot >= 0) return darkColors[slot];
  return "#" + color.slice(1).match(/../g).map((v) => Math.round(parseInt(v, 16) * .6 + 255 * .4).toString(16).padStart(2, "0")).join("");
}
export const finite = (value) =>
  typeof value === "number" && Number.isFinite(value);
export const number = (value, digits = 2) =>
  finite(value)
    ? new Intl.NumberFormat("pt-BR", {
        maximumFractionDigits: digits,
        minimumFractionDigits: digits,
      }).format(value).replace(/^-(?=[0.,]*$)/, "").replace("-", "−")
    : "—";
export const amount = (value, unit, digits = 2) =>
  number(value, digits) + (unit.startsWith("%") ? "" : " ") + unit;
// Leitura na tela: "R$ 4,72 tri", "103,7 milhões de pessoas". Arquivos guardam o valor e a unidade originais.
const short = (value) => number(value, Math.abs(value) < 9.995 ? 2 : 1);
export function readable(value, unit) {
  if (!finite(value)) return "—";
  const size = Math.abs(value);
  const [, currency, rest] = /^(R\$|US\$) milhões(.*)$/.exec(unit) || [];
  if (currency) {
    // O limite considera o arredondamento: 999.960 milhões são "1,00 tri", não "1.000,0 bi".
    const [divisor, name] = size >= 999950 ? [1e6, "tri"] : size >= 999.95 ? [1e3, "bi"] : [1, "mi"];
    // O mês-base dos valores reais aparece no eixo e na nota do gráfico.
    return `${currency} ${short(value / divisor)} ${name}` + (rest.startsWith(" por ") ? rest : "");
  }
  if (unit === "R$ bilhões") return `R$ ${short(value)} bi`;
  if (unit === "mil pessoas")
    return size < 999.5 ? number(value, 0) + " mil pessoas"
      : short(value / 1e3) + (size < 1995 ? " milhão de pessoas" : " milhões de pessoas");
  if (unit === "R$") return "R$ " + number(value, Number.isInteger(value) ? 0 : 2);
  // Cotações: "R$/US$", "US$/€".
  const quote = /^(\S+)\/(R\$|US\$|€|£|¥|CHF|CAD|AUD|SEK|NOK|DKK)$/.exec(unit);
  if (quote) return quote[1] + " " + number(value, 4);
  if (unit === "dias úteis") return number(value, 0) + " dias úteis";
  if (unit === "índice") return number(value) + " pontos";
  if (unit === "índice base 100") return number(value);
  return amount(value, unit);
}
// Escala do eixo. Os pontos continuam na unidade original.
export function axisScale(unit, largest) {
  if (unit === "mil pessoas" && largest >= 1e3) return { divisor: 1e3, unit: "milhões de pessoas" };
  const [, currency, rest] = /^(R\$|US\$) milhões(.*)$/.exec(unit) || [];
  if (!currency) return { divisor: 1, unit };
  const base = rest.replace(/ (\d{4})-(\d{2})$/, " $2/$1");
  return largest >= 1e6 ? { divisor: 1e6, unit: currency + " trilhões" + base }
    : largest >= 1e3 ? { divisor: 1e3, unit: currency + " bilhões" + base }
    : { divisor: 1, unit: currency + " milhões" + base };
}
// Valores do histórico chegam como texto decimal exato.
export const decimalText = (value) =>
  value === "" || value == null ? "—" : number(Number(value), (String(value).split(".")[1] || "").length);
export const monthNumber = (date) =>
  Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
export const monthDate = (month) =>
  `${Math.floor(month / 12)}-${String((month % 12) + 1).padStart(2, "0")}-01`;
export function priceBaseMonth(spec, manifest) {
  if (spec.measure_type === "income_real")
    return spec.income_price_base?.slice(0, 7) || "Indisponível";
  if (spec.allowed_transforms?.some(m => m === "real" || m === "real_yoy_pct"))
    return manifest.price_base_month?.slice(0, 7) || "Indisponível";
  return "Não se aplica";
}
export function timeTreatment(spec) {
  if (spec.frequency === "D") return "Última observação de cada mês concluído, sem média mensal.";
  if (spec.frequency === "Q") return "A data indica o início do trimestre. O valor cobre o trimestre inteiro.";
  if (spec.reference_period === "trimestre móvel")
    return "O mês de referência encerra um trimestre móvel. Dois meses se repetem entre trimestres consecutivos.";
  return "Referência mensal preservada.";
}
// Datas civis de Brasília representadas em ISO, sem conversão para a hora local.
export function seriesFreshness(spec, reference, today, window) {
  if (!reference) return { lag: null, deadline: null, basis: null, status: "Sem dados" };
  const day = 86400000;
  let end, deadline, basis;
  if (window?.reference === reference) {
    ({ end, deadline, basis } = window);
  } else {
    // Arquivos publicados antes da inclusão da agenda usam o limite do catálogo.
    const next = monthNumber(reference) + (spec.frequency === "Q" ? 3 : 1);
    const close = Date.parse(monthDate(next)) - day;
    end = new Date(close).toISOString().slice(0, 10);
    deadline = new Date(close + spec.max_lag_days * day).toISOString().slice(0, 10);
    basis = `Catálogo · ${spec.max_lag_days} dias`;
  }
  return {
    lag: Math.max(0, (Date.parse(today) - Date.parse(end)) / day),
    deadline,
    basis,
    status: today > deadline ? "Acima do limite" : "Dentro do limite",
  };
}
// Janelas que terminam na última referência. Só entram as que o histórico cobre.
export function periodPresets(dates) {
  const months = [...new Set(dates)].sort();
  if (!months.length) return [];
  const end = months.at(-1);
  const presets = [];
  for (const years of [1, 5, 10]) {
    const first = monthNumber(end) - 12 * years + 1;
    if (monthNumber(months[0]) > first) continue;
    presets.push({ key: String(years), label: years === 1 ? "1 ano" : years + " anos",
      start: months.find(date => monthNumber(date) >= first), end });
  }
  return [...presets, { key: "all", label: "Tudo", start: months[0], end }];
}
export function periodRows(rows, start, end) {
  if (!start || !end || start > end)
    throw new Error("Selecione um período válido.");
  return rows.filter((r) => r.date >= start && r.date <= end);
}
export function rebase(rows) {
  const first = rows.find((r) => finite(r.original));
  return rows.map((r) => ({
    ...r,
    base100:
      first && first.original !== 0 && finite(r.original)
        ? (r.original / first.original) * 100
        : null,
  }));
}
export function unit(spec, metric, manifest) {
  if (metric === "business_days") return "dias úteis";
  if (metric === "daily_average") return "R$ milhões por dia útil";
  if (["qoq_pct", "mom_pct", "yoy_pct", "real_yoy_pct", "inflation12", "inflation_ytd"].includes(metric))
    return "%";
  if (["diff_pp", "diff12_pp"].includes(metric)) return "p.p.";
  if (metric === "base100") return "índice base 100";
  if (metric === "real")
    return `R$ milhões de ${manifest.price_base_month?.slice(0, 7) || "base indisponível"}`;
  return spec.unit;
}
export function lagPairs(x, y, lag, start, end) {
  if (!Number.isInteger(lag) || lag < 0 || lag > 24)
    throw new Error("Defasagem inválida.");
  const byMonth = new Map(x.map((r) => [monthNumber(r.date), r.value]));
  return y
    .filter((r) => r.date >= start && r.date <= end)
    .flatMap((r) => {
      const value = byMonth.get(monthNumber(r.date) - lag);
      return finite(value) && finite(r.value)
        ? [{ date: r.date, x: value, y: r.value }]
        : [];
    });
}
// Degraus iguais, como 3,0; 3,1; 3,2, viram diferenças que só mudam na última casa do computador.
export function constant(values) {
  let low = Infinity, high = -Infinity;
  for (const v of values) { low = Math.min(low, v); high = Math.max(high, v); }
  return high - low <= 1e-9 * Math.max(Math.abs(low), Math.abs(high));
}
export function pearson(pairs) {
  if (pairs.length < 12) return null;
  if (constant(pairs.map(p => p.x)) || constant(pairs.map(p => p.y))) return null;
  const n = pairs.length,
    ax = pairs.reduce((a, p) => a + p.x, 0) / n,
    ay = pairs.reduce((a, p) => a + p.y, 0) / n;
  let xx = 0,
    yy = 0,
    xy = 0;
  for (const p of pairs) {
    const x = p.x - ax,
      y = p.y - ay;
    xx += x * x;
    yy += y * y;
    xy += x * y;
  }
  return xx > 0 && yy > 0
    ? Math.max(-1, Math.min(1, xy / Math.sqrt(xx * yy)))
    : null;
}
// Autocorrelação de 1 até `last` meses.
function autocorrelation(values, last) {
  const n = values.length, mean = values.reduce((a, v) => a + v, 0) / n, gap = values.map(v => v - mean);
  const total = gap.reduce((a, v) => a + v * v, 0);
  return Array.from({ length: last }, (_, k) => {
    let sum = 0;
    for (let i = k + 1; i < n; i++) sum += gap[i] * gap[i - k - 1];
    return sum / total;
  });
}
// Meses vizinhos parecidos trazem menos informação do que meses independentes. A amostra efetiva
// desconta isso (Bartlett), e a faixa de 95% usa a transformação de Fisher. Regras em docs/metodologia.md.
export function uncertainty(pairs) {
  const r = pearson(pairs), n = pairs.length;
  if (r === null || pairs.some((p, i) => i && monthNumber(p.date) !== monthNumber(pairs[i - 1].date) + 1)) return null;
  const last = Math.floor(n / 3), x = autocorrelation(pairs.map(p => p.x), last), y = autocorrelation(pairs.map(p => p.y), last);
  const factor = 1 + 2 * x.reduce((sum, v, i) => sum + (1 - (i + 1) / n) * v * y[i], 0);
  const effective = n / Math.max(1, factor), slow = [x[0] >= 0.9, y[0] >= 0.9];
  if (n < 36 || effective < 12 || Math.abs(r) === 1) return { effective, slow, low: null, high: null };
  const z = Math.atanh(r), half = 1.959963984540054 / Math.sqrt(effective - 3);
  return { effective, slow, low: Math.tanh(z - half), high: Math.tanh(z + half) };
}
export const rollingWindows = [12, 24, 36, 60];
// Os pares de lagPairs já estão datados pelo mês de Y. Cada ponto fecha uma
// janela inteira do calendário filtrado, mesmo quando faltam pares no meio.
export function rollingPearson(pairs, start, end, months) {
  if (!rollingWindows.includes(months)) throw new Error("Janela de correlação inválida.");
  const byMonth = new Map();
  for (const p of periodRows(pairs, start, end)) {
    if (finite(p.x) && finite(p.y)) byMonth.set(monthNumber(p.date), p);
  }
  // As referências são sempre no dia 01. Um filtro que começa no dia 02 ou
  // depois já excluiu aquela referência.
  const first = monthNumber(start) + (start.slice(8) === "01" ? 0 : 1);
  const last = monthNumber(end);
  const result = [];
  for (let from = first; from + months - 1 <= last; from++) {
    const sample = [];
    for (let m = from; m < from + months; m++) {
      const pair = byMonth.get(m);
      if (pair) sample.push(pair);
    }
    result.push({
      start: monthDate(from),
      date: monthDate(from + months - 1),
      n: sample.length,
      r: sample.length === months ? pearson(sample) : null,
    });
  }
  return result;
}
function decimal(value) {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(value));
  if (!match) throw new Error("Valor decimal inválido.");
  return {
    n: BigInt((match[1] || "") + match[2] + (match[3] || "")),
    scale: (match[3] || "").length,
  };
}
export function subtract(a, b) {
  const x = decimal(a),
    y = decimal(b),
    s = Math.max(x.scale, y.scale);
  const diff =
    x.n * 10n ** BigInt(s - x.scale) - y.n * 10n ** BigInt(s - y.scale);
  const sign = diff < 0n ? "-" : "",
    digits = (diff < 0n ? -diff : diff).toString().padStart(s + 1, "0");
  return sign + (s ? digits.slice(0, -s) + "." + digits.slice(-s) : digits);
}
export const equalDecimal = (a, b) => decimal(subtract(a, b)).n === 0n;
export function compareCollections(history, meta, earlier, later) {
  if (!meta) throw new Error("Histórico indisponível.");
  const ids = [
      meta.baseline_snapshot_id,
      ...meta.comparisons.map((c) => c.snapshot_id),
    ],
    a = ids.indexOf(earlier),
    b = ids.indexOf(later);
  if (a < 0 || b < 0 || a >= b)
    throw new Error("Escolha uma coleta inicial anterior à coleta final.");
  const selected = new Map(
    ids.slice(a + 1, b + 1).map((id, index) => [id, index]),
  );
  const events = history
    .filter((e) => selected.has(e.snapshot_id))
    .sort((x, y) => selected.get(x.snapshot_id) - selected.get(y.snapshot_id));
  const groups = new Map();
  for (const event of events) {
    const key = `${event.code}/${event.reference_date}`;
    if (!groups.has(key)) groups.set(key, { first: event, last: event });
    else {
      const group = groups.get(key);
      if (
        !event.old_value ||
        !equalDecimal(event.old_value, group.last.new_value)
      )
        throw new Error("Valores intermediários inconsistentes no histórico.");
      group.last = event;
    }
  }
  const result = [];
  for (const { first, last } of groups.values()) {
    if (first.old_value !== "" && equalDecimal(first.old_value, last.new_value))
      continue;
    result.push({
      code: last.code,
      name: last.name,
      reference_date: last.reference_date,
      event_type: first.old_value === "" ? "added_observation" : "revision",
      old_value: first.old_value,
      new_value: last.new_value,
      difference:
        first.old_value === "" ? "" : subtract(last.new_value, first.old_value),
      unit: last.unit,
      difference_unit: last.difference_unit,
      previous_snapshot_id: earlier,
      snapshot_id: later,
    });
  }
  return result.sort(
    (x, y) =>
      Number(x.code) - Number(y.code) ||
      x.reference_date.localeCompare(y.reference_date),
  );
}
// Compara apenas meses consecutivos. Uma lacuna não representa variação zero.
export function latestMonthlyReading(rows, metric) {
  const index = rows.findLastIndex((row) => finite(row[metric]));
  if (index < 0) return null;
  const latest = rows[index], previous = rows[index - 1];
  const consecutive = previous && finite(previous[metric])
    && monthNumber(latest.date) === monthNumber(previous.date) + 1;
  return { latest, previous: consecutive ? previous : null };
}

export function changeCount(changed) {
  if (!changed) return "Sem comparação anterior";
  if (!changed.series_count) return "Nenhuma alteração";
  return changed.series_count === 1 ? "1 indicador alterado" : `${changed.series_count} indicadores alterados`;
}

export function lastChanges(history, meta) {
  if (!meta?.comparisons?.length) return null;
  const comparison = meta.comparisons.at(-1),
    events = history.filter((e) => e.snapshot_id === comparison.snapshot_id);
  return {
    ...comparison,
    events,
    series_count: new Set(events.map((e) => e.code)).size,
  };
}
export function health(monitor, manifest, now = Date.now()) {
  const success = monitor?.last_success_at || manifest.created_at,
    age = (now - Date.parse(success)) / 3600000;
  if (!Number.isFinite(age) || age < -1)
    return ["unknown", "Horário de atualização inconsistente."];
  if (age > 36)
    return [
      "stale",
      "Sem atualização validada há mais de 36 horas. A última base válida continua disponível.",
    ];
  if (["failed", "cancelled"].includes(monitor?.status))
    return [
      "failed",
      "A última tentativa de atualização falhou ou foi interrompida. A última base válida foi preservada.",
    ];
  if (monitor?.status === "running")
    return [
      "running",
      "Atualização em andamento. Os dados exibidos são da última base válida.",
    ];
  if (!monitor) return ["unknown", "Detalhes operacionais indisponíveis."];
  return ["ok", "Última coleta concluída com sucesso."];
}
export const columnLabel = (key) => exportColumns[key] || key;
export function csv(rows, columns, profile = "analysis", header = columnLabel) {
  if (!["excel", "analysis"].includes(profile)) throw new Error("Perfil CSV inválido");
  const keys = columns || [...new Set(rows.flatMap(r => Object.keys(r)))];
  const localized = profile === "excel", separator = localized ? ";" : ",";
  const value = (v, key) => {
    if (typeof v === "number" && !Number.isFinite(v)) throw new Error("Número não finito na exportação");
    let s = v == null ? "" : String(v);
    if (typeof v === "number" && localized) s = s.replace(".", ",");
    const decimalText = ["old_value", "new_value", "difference"].includes(key) && /^-?\d+(?:\.\d+)?$/.test(s);
    if (decimalText && localized) s = s.replace(".", ",");
    if (typeof v === "string" && !decimalText && (/^\s*[=+@-]/.test(s) || /^[\t\r\n]/.test(s))) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return "\ufeff" + [
    keys.map(k => value(localized ? header(k) : k)).join(separator),
    ...rows.map(r => keys.map(k => value(r[k], k)).join(separator)),
  ].join("\r\n");
}

export function compareBase100(rows, codes) {
  codes = [...new Set(codes)];
  if (!codes.length) return { rows: [], base: null };
  const selected = rows.filter((r) => codes.includes(r.code));
  const months = new Map();
  for (const row of selected) {
    if (!months.has(row.date)) months.set(row.date, new Map());
    months.get(row.date).set(row.code, row.original);
  }
  const base = [...months.keys()]
    .sort()
    .find((date) =>
      codes.every(
        (code) =>
          finite(months.get(date).get(code)) &&
          months.get(date).get(code) !== 0,
      ),
    );
  if (!base) return { rows: [], base: null };
  return {
    base,
    rows: selected
      .filter((r) => r.date >= base)
      .map((r) => {
        const value = finite(r.original)
          ? (r.original / months.get(base).get(r.code)) * 100
          : null;
        return { ...r, base100: finite(value) ? value : null };
      })
      .sort((a, b) => a.date.localeCompare(b.date) || a.code - b.code),
  };
}

export function compositionRows(rows, specs, segment) {
  if (!["PF", "PJ"].includes(segment)) throw new Error("Segmento inválido");
  const selected = specs.filter(s => s.credit_composition && s.segment === segment);
  const denominator = segment === "PF" ? 20541 : 20540;
  const codes = new Set([denominator, ...selected.map(s => s.code)]);
  const relevant = rows.filter(r => codes.has(r.code));
  const index = new Map();
  for (const row of relevant) {
    const key = row.code + ":" + row.date;
    if (index.has(key)) throw new Error("Observações duplicadas");
    index.set(key, row.original);
  }
  return [...new Set(relevant.map(r => r.date))].sort().flatMap(date => {
    const total = index.get(denominator + ":" + date) ?? null;
    return selected.map(s => {
      const amount = index.get(s.code + ":" + date) ?? null;
      const valid = finite(amount) && finite(total) && amount >= 0 && amount <= total && total > 0;
      return {date, code:s.code, modality:s.modality, segment, resources:s.resources,
        original:amount, denominator_code:denominator, total,
        share:valid ? 100 * amount / total : null, source:s.source, source_url:s.source_url};
    });
  });
}

// O BCB já publica o comprometimento de renda como média móvel trimestral.
export const incomeCommitmentCode = 29034;
export function transformLabels(labels, code) {
  if (code === incomeCommitmentCode) return {
    ...labels,
    original: "Original do BCB · média móvel de 3 meses",
    ma3: "Média móvel adicional de 3 meses",
  };
  if (code === 432) return { ...labels, ma3: "Média dos 3 últimos fechamentos mensais" };
  return labels;
}
// "Valor original" não acrescenta nada fora do site.
export const embedTitle = (specs, label) => specs.map(s => s.short_name || s.name).join(" · ") + (label === "Valor original" ? "" : " · " + label);
