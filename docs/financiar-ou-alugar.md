# Financiar ou alugar

Em **Crescimento e atividade → Financiar ou alugar**, informe o valor do imóvel, a entrada, o prazo e, se quiser, o aluguel e os juros da proposta. O painel compara o patrimônio de quem compra com o de quem aluga e investe, em reais de hoje. É uma simulação, não uma recomendação.

## A comparação

As duas famílias gastam o mesmo por mês.

- **Quem aluga** investe a entrada, o imposto e o cartório que não pagou e, em cada mês, a diferença entre o custo de comprar e o aluguel.
- **Quem compra** fica com o imóvel, menos a dívida. Quando comprar passa a custar menos por mês, essa família investe a diferença.
- **Aluguel que empata** é o valor em que os dois patrimônios ficam iguais no ano escolhido.
- **Três cenários** mudam só a valorização do imóvel: 2 pontos abaixo da inflação, igual e 2 pontos acima.

## Dados e premissas

| Item | Valor inicial |
|---|---|
| Juros | Mediana dos bancos nos financiamentos com TR, da base de [juros por banco](juros-por-banco.md) |
| Aluguel | Relação entre os preços anunciados de aluguel e venda por metro quadrado do FipeZAP, na cidade escolhida |
| Inflação, rendimento e TR | Média de dez anos do IPCA, do CDI e da TR |
| Valorização do imóvel | Igual à inflação |
| Imposto e cartório | 5% do imóvel (exemplo) |
| Manutenção | 0,5% do imóvel ao ano (exemplo) |
| Seguros e tarifas | R$ 100 por mês (exemplo) |

Todos podem ser alterados em **Mudar as premissas**.

A TR vem do rendimento da poupança pela regra antiga: (1 + rendimento) ÷ 1,005 − 1. Em 25/12/2026, a conta foi igual à série oficial da TR (SGS 7811) nos 263 meses da base.

## Cálculo

- A TR corrige a dívida todo mês, antes dos juros. A taxa mensal é a equivalente à taxa anual.
- No SAC, a dívida é dividida em partes iguais. Na Price, a parcela só muda com a TR.
- Aluguel e seguros mudam uma vez por ano, pela inflação.
- O rendimento paga 15% de imposto, alíquota de aplicações com mais de dois anos. Aportes recentes pagariam um pouco mais.

Seis casos foram recalculados por outro caminho, em outra linguagem, com o mesmo resultado em centavos. Três deles estão nos testes.

## Limites

- Ficam fora FGTS, amortização antecipada, custos e imposto na venda do imóvel, IPTU e condomínio.
- Contratos corrigidos pelo IPCA ou com taxa fixa têm outra conta.
- O resultado muda muito com a valorização do imóvel e o rendimento do investimento, que ninguém sabe prever.

A tela não tem coleta própria. O código está em `web/src/home.js`.
