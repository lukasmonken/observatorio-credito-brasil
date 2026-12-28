import { median } from "./bank-rates.js";
import { finite } from "./model.js";

// Serviços comuns, na ordem da tela e com nomes curtos. Os demais ficam no arquivo para baixar.
export const common = new Map([
  ["1501", "Pacote padronizado I (por mês)"],
  ["1502", "Pacote padronizado II (por mês)"],
  ["1503", "Pacote padronizado III (por mês)"],
  ["1504", "Pacote padronizado IV (por mês)"],
  ["1210", "Saque no caixa eletrônico"],
  ["1209", "Saque no balcão"],
  ["1315", "TED pela internet"],
  ["1313", "TED no balcão"],
  ["1307", "Transferência no mesmo banco, no balcão"],
  ["1214", "Extrato no caixa eletrônico"],
  ["1201", "Segunda via do cartão de débito"],
  ["1602", "Segunda via do cartão de crédito"],
  ["1601", "Anuidade do cartão básico nacional"],
  ["1606", "Anuidade do cartão básico internacional"],
  ["1603", "Saque com cartão de crédito"],
  ["1401", "Uso acima do limite da conta"],
  ["1605", "Aumento emergencial do limite do cartão"],
  ["1205", "Folha de cheque"],
  ["1101", "Cadastro para início de relacionamento"],
]);
const kinds = { bank: "Bancos", finance: "Financeiras" };
const law = "https://normativos.bcb.gov.br/Lists/Normativos/Attachments/49514/Res_3919_v7_P.pdf";

const quantile = (sorted, q) => { const at = (sorted.length - 1) * q, low = Math.floor(at); return sorted[low] + (sorted[Math.ceil(at)] - sorted[low]) * (at - low); };

// Resumo de um serviço. A mediana e a faixa usam só quem cobra, porque muitas instituições declaram zero.
export function feeSummary(rows) {
  const paid = rows.map(r => r[1]).filter(v => v > 0).sort((a, b) => a - b);
  return { total: rows.length, free: rows.length - paid.length, middle: paid.length ? median(paid) : null,
    low: paid.length ? quantile(paid, 0.25) : null, high: paid.length ? quantile(paid, 0.75) : null };
}

export function renderBankFees({ main, data, el, note, select, state, metric, table, details, number, download, message, collectionDate }) {
  const { banks, fees, services, collected_at } = data.bank_fees, day = d => d.split("-").reverse().join("/"), asOf = day(collectionDate(collected_at));
  const money = v => finite(v) ? "R$ " + number(v) : "—", codes = [...common.keys()].filter(code => fees[code]);
  const inKind = (code, kind) => fees[code].filter(r => kind === "all" || banks[r[0]][1] === kind);
  const names = Object.entries(banks).filter(([cnpj]) => codes.some(code => fees[code].some(r => r[0] === cnpj))).map(([cnpj, [name]]) => [cnpj, name]).sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  const start = cnpj => banks[cnpj] ? cnpj : names[0][0];
  main.append(el("div", { class: "filters" }, select("fees-bank", "Primeira instituição", names, start("00000000")), select("fees-other", "Segunda instituição", names, start("00360305"))));
  const [one, two] = [state["fees-bank"], state["fees-other"]], read = (code, cnpj) => fees[code].find(r => r[0] === cnpj)?.[1] ?? null;
  const compared = codes.map(code => ({ name: common.get(code), one: read(code, one), two: read(code, two), middle: feeSummary(inKind(code, "bank")).middle })).filter(r => finite(r.one) || finite(r.two));
  const value = v => finite(v) ? number(v) : "—";
  main.append(el("h3", {}, "Tarifas lado a lado (R$)"),
    compared.length ? el("div", { class: "jobs-table" }, table(compared, [["name", "Serviço"], ["one", banks[one][0], value], ...(one === two ? [] : [["two", banks[two][0], value]]), ["middle", "Tarifa do meio", value]]))
      : message("Estas instituições não declararam os serviços mais comuns."),
    note("É o valor máximo que cada instituição declara cobrar de pessoas físicas. Quem tem pacote, conta digital ou relacionamento pode pagar menos. O traço indica que não há tarifa declarada."),
    note("A tarifa do meio considera só os bancos que cobram: metade cobra mais e metade cobra menos."));

  main.append(el("h3", {}, "Quem cobra mais e quem cobra menos"), el("div", { class: "filters" }, select("fees-service", "Serviço", codes.map(code => [code, common.get(code)])),
    select("fees-kind", "Instituições", [["bank", "Bancos"], ["finance", "Financeiras"], ["all", "Todas"]], "bank")));
  const code = state["fees-service"], rows = inKind(code, state["fees-kind"]), sum = feeSummary(rows);
  if (!rows.length) main.append(message("Nenhuma instituição deste tipo declarou esse serviço."));
  else {
    const list = rows.map(([cnpj, fee, since]) => ({ name: banks[cnpj][0], fee, since })).sort((a, b) => !a.fee - !b.fee || a.fee - b.fee || a.name.localeCompare(b.name, "pt-BR"));
    main.append(el("div", { class: "kpis" }, metric("Tarifa do meio", money(sum.middle), sum.total - sum.free + " cobram"),
      metric("Metade cobra entre", sum.low === null ? "—" : number(sum.low) + " e " + number(sum.high), "Em reais, só quem cobra"), metric("Declaram zero", String(sum.free), "De " + sum.total + " instituições")),
    el("div", { class: "jobs-table" }, table(list, [["name", "Instituição"], ["fee", "Tarifa (R$)", number], ["since", "Em vigor desde", day]])),
    note("Quem declara zero aparece no fim. Tarifa zero pode significar que o serviço é gratuito ou que a instituição não o oferece na prática. Valores muito altos são os declarados pela própria instituição ao Banco Central."));
  }
  main.append(el("h3", {}, "O que é gratuito por lei"),
    note("Todo banco com conta corrente deve oferecer, sem cobrar: cartão de débito, quatro saques, duas transferências para contas do mesmo banco e dois extratos por mês, dez folhas de cheque para quem pode usar cheque e consultas pela internet. Você pode pedir para trocar o pacote pago por esses serviços essenciais."));

  const headers = { code: "Código", service: "Serviço", name: "Instituição", cnpj8: "CNPJ (8 dígitos)", kind: "Tipo", fee_brl: "Tarifa máxima (R$)", since: "Em vigor desde", source: "Fonte", collected_at: "Consulta" };
  const all = Object.entries(fees).flatMap(([c, list]) => list.map(([cnpj, fee, since]) => ({ code: c, service: services[c], name: banks[cnpj][0], cnpj8: cnpj, kind: kinds[banks[cnpj][1]], fee_brl: fee, since, source: "Banco Central do Brasil", collected_at })));
  const panel = details("Detalhes técnicos",
    note("As instituições informam as tarifas ao Banco Central e respondem por elas. O site consulta a lista toda semana. Última consulta em " + asOf + "."),
    note("A lista traz bancos e financeiras que declaram tarifas. Instituições de pagamento, como Nubank, Mercado Pago e PicPay, não aparecem com tarifas nesta base. Cooperativas também ficam fora."),
    note("Os pacotes padronizados têm os mesmos serviços em todos os bancos, por regra do Banco Central. Por isso, dá para comparar o preço. As anuidades são por ano. As demais tarifas são por uso."),
    note("Tarifas declaradas em porcentagem não entram, porque não se comparam com valores em reais. O arquivo traz também os serviços menos comuns."),
    el("div", { class: "actions" }, el("a", { href: "https://dadosabertos.bcb.gov.br/dataset/tarifas-bancarias-por-segmento-e-por-instituicao", target: "_blank", rel: "noopener" }, "Banco Central · Tarifas por instituição"),
      el("a", { href: law, target: "_blank", rel: "noopener" }, "Resolução 3.919 · Serviços gratuitos")));
  panel.className = "technical-details";
  main.append(download("Baixar todas as tarifas · CSV", all, "tarifas-dos-bancos.csv", undefined, k => headers[k]), panel);
}
