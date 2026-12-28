# CDI e poupança

Em **Inflação → CDI e poupança**, informe o valor, o mês do depósito, o mês do resgate e quanto o CDB paga do CDI. O painel mostra quanto a pessoa teria no CDB, já sem o imposto, e na poupança, e quanto seria preciso para empatar com a inflação. Mostra o que já aconteceu. Não é previsão nem recomendação.

## Cálculo

- Depósito e resgate são no dia 1º. Contam só os meses completos entre as duas datas. O resgate mais recente depende do IPCA do mês anterior.
- **CDI:** taxa acumulada no mês, SGS 4391. Para percentuais diferentes de 100%, a taxa do mês é repartida em 21 dias úteis, porque o percentual incide sobre a taxa diária.
- **Poupança:** rendimento de quem depositou no dia 1º. Depósitos até 01/05/2012 usam a regra antiga (SGS 7828) até o resgate. Os seguintes usam a regra atual (SGS 196).
- **Inflação:** IPCA, SGS 433. O rendimento descontada a inflação é (valor final ÷ valor corrigido) − 1.

## Impostos

O CDB paga imposto de renda sobre o rendimento, conforme o prazo: 22,5% até 180 dias, 20% de 181 a 360, 17,5% de 361 a 720 e 15% acima de 720 ([Lei 11.033/2004](https://www2.camara.leg.br/legin/fed/lei/2004/lei-11033-21-dezembro-2004-535177-normaatualizada-pl.pdf)). Essas alíquotas valem para aplicações feitas a partir de 01/01/2005, início do histórico desta tela. A Medida Provisória 1.303/2025, que as mudaria, perdeu a validade em outubro de 2025. Se uma nova lei mudar as alíquotas, a função `taxRate`, em `web/src/savings.js`, precisa ser atualizada.

A poupança é isenta para pessoas físicas. LCI e LCA emitidas até 31/12/2026 também são. As emitidas a partir de 01/01/2027 pagam 5% do rendimento ([Lei 15.588/2026](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/lei/l15588.htm)). A tabela do CDB não mudou. O IOF, cobrado em resgates com menos de 30 dias, não entra na conta. Isso só afeta uma aplicação de um único mês em fevereiro.

## Conferência

Em 24/12/2026, os resultados foram comparados com a Calculadora do Cidadão, do Banco Central, para R$ 1.000,00 de janeiro de 2015 a dezembro de 2026:

| Aplicação | Site | Calculadora do Cidadão |
|---|---:|---:|
| Poupança, regra atual | 2.078,97 | 2.078,97 |
| Poupança, regra antiga | 2.307,83 | 2.307,83 |
| 100% do CDI | 3.118,40 | 3.118,36 |
| 90% do CDI | 2.783,22 | 2.783,19 |
| 120% do CDI | 3.914,64 | 3.914,58 |

A diferença no CDI vem do arredondamento da taxa mensal em duas casas.

## Atualização

`python scripts/update_savings.py` grava `data/extensions/savings.json`. A rotina `update-extensions.yml` executa a coleta às segundas, quartas e sextas. Só entram meses encerrados, com as três séries completas. Em caso de falha, o site mantém a última versão válida.
