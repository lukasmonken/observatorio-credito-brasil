// Página que reúne as calculadoras. Cada uma abre aqui e, quando tem um assunto, também na página dele.
import { shareHash } from "./share.js";

// Nome, página do assunto, aba e resumo.
export const calculators = [
  { title: "Renda e trabalho", items: [
    ["CLT ou PJ", "labor", "work", "Quanto sobra por mês em cada forma de contratação, com impostos, férias e 13º."],
    ["Salário e inflação", "labor", "salary", "Se o seu salário ganhou ou perdeu poder de compra."],
  ] },
  { title: "Dívidas e empréstimos", items: [
    ["Dívida no cartão ou cheque especial", "ifdata", "debt", "Em quanto tempo a dívida acaba e quanto custa em juros."],
    ["Trocar a dívida de banco", "ifdata", "switch", "Se compensa levar o empréstimo para outro banco."],
    ["Simulador de empréstimo", "ifdata", "loan", "Parcela e total de juros, com as taxas publicadas de cada banco."],
    ["Antecipar parcelas", "ifdata", "prepay", "Desconto ao pagar antes as parcelas de um contrato."],
  ] },
  { title: "Compras e moradia", items: [
    ["À vista ou parcelado", "calculators", "cash", "Qual desconto compensa mais do que deixar o dinheiro rendendo."],
    ["Conversor de moedas", "external", "exchange", "Dólar, euro e outras moedas em reais, hoje ou em uma data passada."],
    ["Reajuste de aluguel", "activity", "rent", "Novo valor pelo IPCA, INPC ou IGP-M."],
    ["Financiar ou alugar", "activity", "home", "Patrimônio de quem compra e de quem aluga e investe a diferença."],
  ] },
  { title: "Guardar dinheiro", items: [
    ["Reserva de emergência", "calculators", "reserve", "Quanto guardar e em quanto tempo."],
    ["Tesouro Direto até o vencimento", "calculators", "bonds", "Quanto cada título paga no fim, após imposto e custódia."],
    ["Renda mensal", "inflation", "income", "Quanto investir em Educa+ e Renda+ para receber todo mês, por muitos anos."],
    ["Quanto guardar por mês", "inflation", "goal", "Valor mensal para chegar a um objetivo no prazo."],
    ["CDI e poupança", "inflation", "savings", "Quanto um valor teria rendido no CDB e na poupança, frente à inflação."],
  ] },
  { title: "Inflação", items: [
    ["Minha inflação", "inflation", "basket", "A inflação conforme os seus gastos, ao lado da oficial."],
    ["Corrigir um valor", "inflation", "calculator", "Quanto um valor do passado representa hoje, pelo IPCA, INPC ou IGP-M."],
  ] },
];
export const tools = calculators.flatMap(group => group.items.map(([name, page, view, text]) => ({ group: group.title, name, page, view, text })));
const address = view => shareHash("calculators", { "calculators-view": view });

export function renderCalculators(main, { el, note }) {
  main.append(...calculators.map(({ title, items }) => el("section", { class: "tool-group" }, el("h3", {}, title),
    el("ul", {}, items.map(([name, , view, text]) => el("li", {}, el("a", { href: address(view) }, name), el("p", {}, text)))))),
  note("As contas são feitas no seu aparelho. Os valores digitados não são enviados. Os resultados são estimativas, não uma oferta nem recomendação."));
}

// Barra no topo de uma ferramenta aberta: volta para a lista ou troca de calculadora.
export function toolBar(view, { el }) {
  return el("div", { class: "tool-bar" }, el("a", { href: "#calculators" }, "Todas as calculadoras"),
    el("label", { for: "calculators-view" }, "Calculadora", el("select", { id: "calculators-view",
      onchange: e => { location.hash = address(e.target.value); } }, calculators.map(({ title, items }) =>
      el("optgroup", { label: title }, items.map(([name, , key]) => {
        const option = el("option", { value: key }, name);
        option.selected = key === view;
        return option;
      }))))));
}
