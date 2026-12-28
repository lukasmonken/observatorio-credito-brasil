import { finite } from "./model.js";
import { shareHash } from "./share.js";

// Nome simples para o nome usado pela fonte. Uma conta nova aparece com o nome original.
const court = "Sentenças judiciais e precatórios";
const plain = new Map(Object.entries({
  "RECEITA TOTAL": "Receita total", "Receita Administrada pela RFB": "Impostos e contribuições da Receita Federal", "Imposto sobre a Importação": "Imposto de importação", "IPI": "Imposto sobre produtos industrializados (IPI)",
  "IPI - Fumo": "Fumo", "IPI - Bebidas": "Bebidas", "IPI - Automóveis": "Automóveis", "IPI - Vinculado à importação": "Produtos importados", "IPI - Outros": "Outros produtos",
  "Imposto sobre a Renda": "Imposto de renda", "I.R. - Pessoa Física": "Pago pelas pessoas físicas", "I.R. - Pessoa Jurídica": "Pago pelas empresas", "I.R. - Retido na fonte": "Retido na fonte",
  "IRRF - Rendimentos do Trabalho": "Salários e outros rendimentos do trabalho", "IRRF - Rendimentos do Capital": "Aplicações e outros rendimentos do capital",
  "IRRF - Rendimentos de Residentes no Exterior": "Rendimentos de quem mora no exterior", "IRRF - Outros Rendimentos": "Outros rendimentos",
  "IOF": "Imposto sobre operações financeiras (IOF)", "CSLL": "Contribuição sobre o lucro das empresas (CSLL)", "CPMF": "CPMF (extinta)", "CIDE - Combustíveis": "Cide dos combustíveis",
  "Outras Receitas Administradas pela RFB": "Outros tributos", "Arrecadação Líquida para o RGPS": "Contribuições ao INSS", "Arrecadação Líquida para o RGPS - Urbana": "Urbana",
  "Arrecadação Líquida para o RGPS - Rural": "Rural", "Receitas Não Administradas pela RFB": "Dividendos, petróleo, concessões e outras receitas", "Concessões e Permissões": "Concessões e permissões",
  "Dividendos e Participações": "Dividendos das empresas", "BNB": "Banco do Nordeste", "Empresa Brasileira de Correios e Telégrafos (Correios)": "Correios", "Demais Dividendos e Participações": "Outras empresas",
  "Contr. Plano de Seguridade Social do Servidor": "Contribuição dos servidores à previdência", "Receitas de Exploração de Recursos Naturais": "Exploração de recursos naturais, como petróleo",
  "Receitas Próprias (fontes 50, 81 e 82)": "Receitas próprias dos órgãos", "Contribuição do Salário Educação": "Salário-educação", "Complemento para o FGTS (LC nº 110/01)": "Complemento do FGTS",
  "Demais Receitas Não Administradas pela RFB": "Outras receitas", "Receitas de Operações com Ativos": "Operações com ativos",
  "TRANSF. POR REPARTIÇÃO DE RECEITA": "Repasses obrigatórios da receita", "FPM / FPE / IPI-EE": "Fundos de participação de estados e municípios", "Fundos Constitucionais": "Fundos constitucionais regionais",
  "Repasse Total": "Repasse total", "Superávit dos Fundos": "Superávit dos fundos", "Transferência de Contribuição do Salário Educação": "Salário-educação",
  "Transferências de Exploração de Recursos Naturais": "Exploração de recursos naturais, como petróleo", "Transferência da CIDE - Combustíveis": "Cide dos combustíveis",
  "Demais Transferências por Repartição de Receita": "Outros repasses", "RECEITA LÍQUIDA": "Receita líquida", "DESPESA TOTAL": "Despesa total",
  "Benefícios Previdenciários": "Aposentadorias, pensões e auxílios do INSS", "Benefícios Previdenciários - Urbano": "Urbanos", "Benefícios Previdenciários - Rural": "Rurais",
  "Sent. Judiciais e Precatórios de Benefícios Previdenciários - Urbano": court, "Sent. Judiciais e Precatórios de Benefícios Previdenciários - Rural": court,
  "Sent. Judiciais e Precatórios de Pessoal e Encargos": court, "Sentenças Judiciais e Precatórios de BPC/LOAS": court, "Sentenças Judiciais e Precatórios (Custeio e Capital)": court,
  "Pessoal e Encargos Sociais": "Servidores: salários, aposentadorias e encargos", "Outras Despesas Obrigatórias": "Outras despesas obrigatórias", "Abono e Seguro Desemprego": "Abono salarial e seguro-desemprego",
  "Abono": "Abono salarial", "Seguro Desemprego": "Seguro-desemprego", "Seguro Defeso": "Seguro-defeso dos pescadores", "Apoio Fin. EE/MM": "Apoio financeiro a estados e municípios",
  "Benefícios de Legislação Especial e Indenizações": "Benefícios de leis especiais e indenizações", "Benefícios de Prestação Continuada da LOAS/RMV": "Benefício de Prestação Continuada (BPC)",
  "Créditos Extraordinários": "Créditos extraordinários", "Compensação ao RGPS pelas Desonerações da Folha": "Compensação ao INSS pela desoneração da folha", "Fabricação de Cédulas e Moedas": "Fabricação de cédulas e moedas",
  "FUNDEB (Complem. União)": "Fundeb, parte da União", "Fundo Constitucional DF (Custeio e Capital)": "Fundo Constitucional do Distrito Federal",
  "Legislativo/Judiciário/MPU/DPU (Custeio e Capital)": "Legislativo, Judiciário, Ministério Público e Defensoria", "Lei Kandir (LC nº 87/96 e 102/00) e LC nº 176 de 2020": "Compensação aos estados (Lei Kandir)",
  "Subsídios, Subvenções e Proagro": "Subsídios, subvenções e Proagro", "Operações Oficiais de Crédito e Reordenamento de Passivos": "Crédito oficial e reordenamento de passivos",
  "Transferências ANA": "Repasses da agência de águas (ANA)", "Transferências Multas ANEEL": "Repasses de multas da Aneel", "Impacto Primário do FIES": "Fies", "Financiamento de Campanha Eleitoral": "Financiamento de campanhas eleitorais",
  "Demais Despesas Obrigatórias": "Outras", "Demais Subsídios e Subvenções": "Outros subsídios e subvenções", "Ressarc. Est/Mun. Comb. Fósseis": "Ressarcimento a estados e municípios por combustíveis fósseis",
  "Equalização de invest. rural e agroindustrial": "Equalização de investimento rural e agroindustrial", "Subv. Parcial à Remuneração por Cessão de Energia Elétrica de Itaipu": "Subvenção à energia cedida por Itaipu",
  "Despesas do Poder Executivo Sujeitas à Programação Financeira": "Programas e funcionamento dos ministérios", "Obrigatórias com Controle de Fluxo": "Obrigatórias, como Bolsa Família e saúde",
  "Despesas Discricionárias": "Não obrigatórias (discricionárias)", "Demais": "Outras áreas", "RESULTADO PRIMÁRIO GOVERNO CENTRAL - ACIMA DA LINHA": "Resultado primário",
  "JUROS NOMINAIS": "Juros da dívida", "RESULTADO NOMINAL DO GOVERNO CENTRAL": "Resultado com os juros",
}));
const overview = ["1", "2", "3", "4", "5", "9", "10"], balances = new Set(["5", "10"]);
const windows = { rolling: "Últimos 12 meses", year: "Acumulado no ano", month: "No mês" };

export const plainName = account => plain.get(account.name) || account.name;
export const parentOf = code => code.split(".").slice(0, -1).join(".");
const childrenOf = (accounts, code) => accounts.filter(a => parentOf(a.code) === code);
const size = (dates, i, period) => period === "month" ? 1 : period === "year" ? Number(dates[i].slice(5, 7)) : 12;

// Soma do período que termina no mês `i`, em R$ milhões. Período incompleto fica sem valor.
export function total({ dates, factors }, account, i, period, real) {
  const start = i - size(dates, i, period) + 1;
  if (start < 0 || i >= dates.length) return null;
  let sum = 0;
  for (let j = start; j <= i; j++) {
    if (!finite(account.values[j])) return null;
    sum += account.values[j] * (real ? factors[j] : 1);
  }
  return sum;
}

// Os juros saem um mês depois das demais contas. Vale o último mês publicado até o escolhido.
export const latest = (account, i) => Math.min(i, account.values.findLastIndex(finite));
const starts = account => account.values.findIndex(v => v);
// Antes do primeiro valor, a fonte ainda não abria a conta. Uma soma que inclui esses meses não serve de comparação.
const covers = ({ dates }, account, i, period) => starts(account) >= 0 && i - size(dates, i, period) + 1 >= starts(account);

// Partes de uma conta. Uma única parte é um "dos quais": já está no valor e não o divide.
export function partsOf(base, code, chosen, period, real) {
  const owner = base.accounts.find(a => a.code === code), i = latest(owner, chosen);
  const change = (account, value, before) => before > 0 && value >= 0 && covers(base, account, i - 12, period) ? 100 * (value / before - 1) : null;
  const read = account => {
    const value = total(base, account, i, period, real), before = total(base, account, i - 12, period, real);
    return { code: account.code, name: plainName(account), value, before, change: change(account, value, before), at: i };
  };
  const parent = read(owner), all = childrenOf(base.accounts, code).map(read);
  const complete = row => ({ ...row, share: parent.value ? 100 * row.value / parent.value : null });
  // Meio milhão de reais: abaixo disso, a tela mostraria só zeros.
  const seen = row => Math.abs(row.value || 0) >= 0.5 || Math.abs(row.before || 0) >= 0.5;
  if (!finite(parent.value) || !all.length) return { parent, parts: [], inside: [] };
  if (all.length === 1) return { parent, parts: [], inside: all.filter(seen).map(complete) };
  // Nos anos antigos, a fonte nem sempre abre todo o valor.
  const rest = key => finite(parent[key]) ? parent[key] - all.reduce((t, r) => t + (r[key] || 0), 0) : null;
  const missing = { code: null, name: "Sem detalhamento na fonte", value: rest("value"), before: rest("before"), change: null };
  const parts = all.filter(seen).sort((a, b) => b.value - a.value);
  if (Math.abs(missing.value) >= 0.5 && parts.length || Math.abs(missing.before || 0) >= 0.5 && parts.length) parts.push(missing);
  return { parent, parts: parts.map(complete), inside: [] };
}

export function renderPublicAccounts({ main, data, el, note, select, state, metric, table, details, number, month, download, message, charts, colors, collectionDate }) {
  const base = data.public_accounts, { dates, accounts } = base, last = dates.length - 1, find = code => accounts.find(a => a.code === code);
  // Sem 24 meses não há 12 meses anteriores para comparar.
  main.append(el("div", { class: "filters" }, select("accounts-date", "Mês final", dates.slice(23).reverse().map(d => [d, month(d)]), dates[last]),
    select("accounts-period", "Período somado", Object.entries(windows), "rolling"),
    select("accounts-price", "Valores", [["real", "Corrigidos pela inflação"], ["nominal", "Da época"]], "real")));
  const i = dates.indexOf(state["accounts-date"]), period = state["accounts-period"], real = state["accounts-price"] === "real";
  const open = find(state["accounts-open"]);
  const span = j => { const from = dates[j - size(dates, j, period) + 1]; return (from === dates[j] ? "" : month(from) + " a ") + month(dates[j]); };
  const money = real ? "em reais de " + month(dates[last]) : "em valores da época";
  const bn = v => finite(v) ? number(v / 1000) : "—", signed = (v, digits) => finite(v) ? (Number(v.toFixed(digits)) > 0 ? "+" : "") + number(v, digits) : "—";
  const amount = v => !finite(v) ? "—" : Math.abs(v) >= 999950 ? "R$ " + number(v / 1e6) + " tri" : Math.abs(v) >= 999.95 ? "R$ " + number(v / 1000, 1) + " bi" : "R$ " + number(v, 1) + " mi";
  const address = code => shareHash("fiscal", { ...state, "fiscal-view": "contas", "accounts-open": code });
  const names = new Map(accounts.map(a => [a.code, plainName(a)]));
  const link = code => code ? el("a", { href: address(code) }, names.get(code)) : "Sem detalhamento na fonte";
  const read = code => partsOf(base, code, i, period, real).parent;

  if (!open) {
    const rows = overview.filter(find).map(read).map(r => ({ ...r, difference: finite(r.value) && finite(r.before) ? r.value - r.before : null }));
    const card = code => {
      const row = rows.find(r => r.code === code), balance = balances.has(code) && row.value ? (row.value > 0 ? " · Superávit" : " · Déficit") : "";
      return metric(row.name + balance, amount(row.value), (row.at < i ? "Até " + month(dates[row.at]) + " · " : "") + "Um ano antes: " + amount(row.before));
    };
    main.append(el("h3", {}, "Contas do governo federal · " + span(i)), el("div", { class: "kpis" }, ["3", "4", "5", "10"].map(card)));
    const late = rows.find(r => r.at < i);
    const named = code => rows.find(r => r.code === code).at < i ? el("span", {}, link(code), " até " + month(dates[late.at])) : link(code);
    if (late) main.append(note("Os juros saem um mês depois das outras contas. Por isso, eles e o resultado com os juros vão só até " + month(dates[late.at]) + "."));
    main.append(note("Clique em uma conta para ver do que ela é feita. Valores em R$ bilhões, " + money + "."),
      el("div", { class: "jobs-table accounts-table" }, table(rows, [["code", "Conta", named], ["value", "Valor (R$ bi)", bn], ["before", "1 ano antes (R$ bi)", bn], ["difference", "Diferença (R$ bi)", v => signed(finite(v) ? v / 1000 : v, 2)]])),
      note("Receita total menos repasses dá a receita líquida. Tirando a despesa, chega-se ao resultado primário. O resultado com os juros inclui ainda pequenos ajustes da fonte."));
  } else {
    const code = open.code, { parent, parts, inside } = partsOf(base, code, i, period, real), path = code.split(".").map((_, k, all) => all.slice(0, k + 1).join("."));
    main.append(el("div", { class: "accounts-path", role: "group", "aria-label": "Caminho da conta" }, el("a", { href: address(undefined) }, "Visão geral"),
      path.slice(0, -1).flatMap(c => [el("span", { "aria-hidden": "true" }, "›"), link(c)])));
    const root = code.startsWith("4.") ? "4" : /^[12](\.|$)/.test(code) && code !== "1" ? "1" : null, whole = root && read(root), above = path.length > 2 ? read(path.at(-2)) : null;
    const share = (part, all) => { const v = finite(part) && all ? 100 * part / all : null; return v == null ? "—" : v > 0 && v < 0.05 ? "Menos de 0,1%" : number(v, 1) + "%"; };
    const cards = [metric("Valor", amount(parent.value), span(parent.at)), metric("Um ano antes", amount(parent.before), parent.change == null ? "Sem comparação" : signed(parent.change, 1) + "% de lá para cá")];
    if (whole) cards.push(metric(root === "4" ? "Parte da despesa total" : "Parte da receita total", share(parent.value, whole.value), "Um ano antes: " + share(parent.before, whole.before)));
    if (above) cards.push(metric("Parte da conta acima", share(parent.value, above.value), above.name));
    main.append(el("h3", {}, parent.name), el("div", { class: "kpis" }, cards), note("Valores " + money + "."));
    const columns = [["code", "Conta", link], ["value", "Valor (R$ bi)", bn], ["share", "Parte (%)", v => finite(v) ? number(v, 1) : "—"], ["change", "1 ano (%)", v => signed(v, 1)]];
    if (parts.length) main.append(el("h3", {}, "Do que é feita · " + span(parent.at)), el("div", { class: "jobs-table accounts-table" }, table(parts, columns)));
    if (inside.length) main.append(el("h3", {}, "Já incluído neste valor · " + span(parent.at)), el("div", { class: "jobs-table accounts-table" }, table(inside, columns)));
    if (!finite(parent.value)) main.append(message("Esta conta ainda não tem valores para o período escolhido.", "alert"));
    else if (!parts.length && !inside.length) main.append(note("A fonte não divide esta conta em partes neste período."));
    if (code.startsWith("4.4")) main.append(note("As áreas não incluem os salários dos servidores, que ficam em uma conta própria. A divisão por área começa em 2008."));
    if (code.startsWith("4.3.7")) main.append(note("Reúne gastos urgentes e imprevistos, como os da pandemia, de várias áreas."));
  }

  const shown = open ? [open] : [find("3"), find("4")], title = (open ? plainName(open) : "Receita líquida e despesa total") + " · " + windows[period];
  // Começa no primeiro período completo desde que a fonte abre a conta.
  const months = dates.map((date, j) => ({ date, j })).filter(({ j }) => shown.every(a => covers(base, a, j, period) && j <= latest(a, last))), source = "Tesouro Nacional, Resultado do Tesouro Nacional";
  if (months.length) {
    const lines = shown.map((account, k) => ({ name: plainName(account), color: colors[k], unit: "R$ milhões", metric: "value", rows: months.map(({ date, j }) => ({ date, value: total(base, account, j, period, real) })) }));
    const range = month(months[0].date) + " a " + month(months.at(-1).date), plot = el("div", { class: "chart", role: "group", "aria-label": title + " · " + range });
    main.append(el("section", { class: "chart-wrap" }, el("h3", {}, title), plot, note(source + " · " + range + " · Valores " + money),
      details("Ver histórico em tabela", table(months.map(({ date }, n) => ({ date, ...Object.fromEntries(lines.map((l, k) => ["v" + k, l.rows[n].value])) })).reverse(),
        [["date", "Mês final", month], ...lines.map((l, k) => ["v" + k, l.name + " (R$ bi)", bn])]))));
    charts().then(c => c.drawLines(plot, lines, ["R$ milhões"], { title, source, period: range, asOf: collectionDate(base.collected_at) }))
      .catch(() => { if (plot.isConnected) plot.replaceChildren(message("Gráfico indisponível. Consulte o histórico em tabela.", "error")); });
  }

  const headers = { code: "Código", account: "Conta", original: "Nome na fonte", above: "Conta acima", start: "Mês inicial", end: "Mês final", nominal: "Valor da época (R$ milhões)",
    corrected: "Valor em reais de " + month(dates[last]) + " (R$ milhões)", before: "Um ano antes, em reais de " + month(dates[last]) + " (R$ milhões)", source: "Fonte" };
  const line = (account, j) => ({ code: account.code, account: plainName(account), original: account.name, above: names.get(parentOf(account.code)) || null, start: dates[j - size(dates, j, period) + 1], end: dates[j],
    nominal: total(base, account, j, period, false), corrected: total(base, account, j, period, true), before: total(base, account, j - 12, period, true), source });
  const exact = row => ({ ...row, ...Object.fromEntries(["nominal", "corrected", "before"].map(k => [k, finite(row[k]) ? Math.round(row[k] * 1000) / 1000 : null])) });
  const updated = base.source_updated_at.slice(0, 10).split("-").reverse().join("/");
  const panel = details("Detalhes técnicos",
    ...(open ? [note("Na fonte, esta é a conta " + open.code + ", “" + open.name + "”.")] : []),
    note("São as contas do Tesouro Nacional, da Previdência Social e do Banco Central. Estados, municípios e empresas estatais ficam fora."),
    note("A correção pela inflação é a do próprio Tesouro, pelo IPCA, até " + month(dates[last]) + ". Os valores são de caixa, no momento do pagamento ou do recebimento."),
    note("As partes somam o valor da conta. Quando a fonte não abre tudo, como nos anos mais antigos, a diferença aparece em “Sem detalhamento na fonte”. Contas zeradas nos dois períodos não aparecem."),
    note("Em setembro de 2010, a capitalização da Petrobras aumentou ao mesmo tempo as receitas e as despesas. Por isso, há um salto nos períodos que incluem esse mês."),
    note("Despesas de saúde e educação aparecem em mais de uma conta. Por isso, nenhuma delas sozinha é o gasto total da área."),
    note("Publicação da fonte em " + updated + ", com dados até " + month(dates[last]) + ". O Tesouro pode revisar os meses anteriores."),
    el("div", { class: "actions" }, el("a", { href: base.source_url, target: "_blank", rel: "noopener" }, "Tesouro Transparente"), el("a", { href: base.file_url, target: "_blank", rel: "noopener" }, "Planilha oficial · XLSX")));
  panel.className = "technical-details";
  main.append(el("div", { class: "actions" }, download("Baixar todas as contas do período · CSV", accounts.map(a => exact(line(a, latest(a, i)))), "contas-publicas.csv", undefined, k => headers[k]),
    el("a", { class: "text-link", href: shareHash("bulletin", { "bulletin-view": "contas" }) }, "Boletim mensal em PDF"),
    ...(open && months.length ? [download("Baixar o histórico desta conta · CSV", months.map(({ j }) => exact(line(open, j))), "conta-" + open.code + ".csv", undefined, k => headers[k])] : [])), panel);
}
