// Página que reúne as calculadoras. Cada uma continua na página do seu assunto.
import { shareHash } from "./share.js";

export const calculators = [
  { title: "Renda e trabalho", items: [
    ["CLT ou PJ", "labor", "work", "Quanto sobra por mês em cada forma de contratação, com impostos, férias e 13º."],
  ] },
  { title: "Dívidas e empréstimos", items: [
    ["Simulador de empréstimo", "ifdata", "loan", "Parcela e total de juros, com as taxas publicadas de cada banco."],
    ["Antecipar parcelas", "ifdata", "prepay", "Desconto ao pagar antes as parcelas de um contrato."],
  ] },
  { title: "Moradia", items: [
    ["Financiar ou alugar", "activity", "home", "Patrimônio de quem compra e de quem aluga e investe a diferença."],
  ] },
  { title: "Guardar dinheiro", items: [
    ["Quanto guardar por mês", "inflation", "goal", "Valor mensal para chegar a um objetivo no prazo."],
    ["CDI e poupança", "inflation", "savings", "Quanto um valor teria rendido no CDB e na poupança, frente à inflação."],
  ] },
  { title: "Inflação", items: [
    ["Corrigir um valor", "inflation", "calculator", "Quanto um valor do passado representa hoje, pelo IPCA, INPC ou IGP-M."],
  ] },
];

export function renderCalculators(main, { el, note }) {
  main.append(...calculators.map(({ title, items }) => el("section", { class: "tool-group" }, el("h3", {}, title),
    el("ul", {}, items.map(([name, page, view, text]) => el("li", {},
      el("a", { href: shareHash(page, { [page + "-view"]: view }) }, name), el("p", {}, text)))))),
  note("As contas são feitas no seu aparelho. Os valores digitados não são enviados. Os resultados são estimativas, não uma oferta nem recomendação."));
}
