# Calculadoras

**Análises → Calculadoras** reúne as 17 simulações do site. Cada uma abre na própria página. As que têm um assunto também continuam nas abas do tema. As contas são feitas no aparelho de quem usa. O site não recebe os valores digitados.

| Calculadora | Também em | Cálculo |
|---|---|---|
| CLT ou PJ | Trabalho e renda | [Regras](clt-ou-pj.md) |
| Salário e inflação | Trabalho e renda | Abaixo |
| Dívida no cartão ou cheque | Instituições financeiras | Abaixo |
| Trocar a dívida de banco | Instituições financeiras | Abaixo |
| Simulador de empréstimo | Instituições financeiras | [Regras](simulador-emprestimo.md) |
| Antecipar parcelas | Instituições financeiras | [Regras](antecipar-parcelas.md) |
| À vista ou parcelado | — | Abaixo |
| Conversor de moedas | Setor externo e câmbio | [Regras](conversor-moedas.md) |
| Reajuste de aluguel | Crescimento e atividade | Abaixo |
| Financiar ou alugar | Crescimento e atividade | [Regras](financiar-ou-alugar.md) |
| Reserva de emergência | — | Abaixo |
| Renda mensal | Inflação | [Regras](tesouro-direto.md#renda-mensal) |
| Tesouro Direto até o vencimento | — | [Regras](tesouro-direto.md) |
| Quanto guardar por mês | Inflação | [Regras](quanto-guardar.md) |
| CDI e poupança | Inflação | [Regras](cdi-poupanca.md) |
| Minha inflação | Inflação | Abaixo |
| Corrigir um valor | Inflação | [Regras](calculadora-inflacao.md) |

## Salário e inflação

Corrige o salário antigo pelo INPC ou IPCA, do mês inicial ao final, com os dois incluídos, e compara com o atual. É a mesma regra da calculadora Corrigir um valor. Também mostra a variação do salário mínimo no período.

## Dívida no cartão ou cheque

A cada mês, a dívida recebe os juros e depois o pagamento. Sem uma taxa informada, usa a mediana entre as instituições na coleta de [juros por banco](juros-por-banco.md).

- **Cartão:** taxa do rotativo no primeiro mês e do parcelado nos seguintes. A soma dos juros para no valor original da dívida, como manda a Lei 14.690/2023.
- **Cheque especial:** uma taxa só. Acima de 8% ao mês, a tela avisa do limite da Resolução CMN 4.765/2019.

A conta vai até 50 anos. Acima disso, a tela mostra "Mais de 50 anos". "Não quita" aparece só quando o pagamento não vence os juros, o que não ocorre no cartão, por causa do teto. O pagamento para quitar em 12 meses segue as mesmas taxas e o mesmo teto.

Novas compras, multa por atraso e tarifas não entram.

## Trocar a dívida de banco

A dívida de hoje é o valor presente das parcelas que faltam, pela taxa do contrato atual. A conta refaz as parcelas com a nova taxa no mesmo prazo e também com a mesma parcela. Os custos informados reduzem a economia. Os juros que empatam são os que igualam o total dos dois contratos. A portabilidade segue a Resolução CMN 5.057/2022.

## À vista ou parcelado

Calcula quanto precisa estar aplicado hoje para pagar todas as parcelas, com resgate no mês de cada uma e imposto de renda descontado. Se esse valor for maior que o preço à vista, pagar à vista sai mais barato. O rendimento é a média do CDI nos últimos 12 meses com dados.

## Reajuste de aluguel

Acumula os 12 meses até o mês anterior ao reajuste, pelo IPCA, INPC ou IGP-M. O mês mais recente avança sozinho quando sai o índice novo.

## Reserva de emergência

A meta é o gasto essencial vezes o número de meses. O tempo é o primeiro mês em que os depósitos, com rendimento e após o imposto, chegam à meta. Usa a mesma taxa e a mesma conta de Quanto guardar por mês.

## Minha inflação

Usa a inflação mensal dos nove grupos do IPCA (séries SGS 1635 a 1643). Calcula quanto as compras de hoje custavam no início do período e compara com o gasto atual. Só entram meses com todos os grupos publicados.

## Atualização

Taxas, índices, salário mínimo e CDI vêm das coletas automáticas do site. Os limites de juros do cartão e do cheque especial só mudam por lei ou norma e precisam de alteração no código.

## Conferência

Em 28/12/2026:

- O reajuste de janeiro de 2025 pelo IPCA deu 4,83%, a inflação oficial de 2024. O de janeiro de 2024 pelo IGP-M deu −3,18%, o resultado de 2023.
- Com os pesos do IBGE, a conta de Minha inflação reproduz o IPCA de junho de 2026.
- Dívida, troca, parcelamento e reserva foram conferidos com exemplos calculados à mão, que estão em `web/tests/new-tools.test.mjs`.

O texto integral da Resolução CMN 5.057 não abriu no ambiente de desenvolvimento. As regras de portabilidade foram conferidas por busca, em trechos da norma anterior e páginas de bancos. O limite do cartão e o do cheque especial também foram conferidos por busca.
