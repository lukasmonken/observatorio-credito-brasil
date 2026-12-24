# Calculadora de inflação

Em **Inflação → Calculadora**, informe um valor em reais, o índice, o mês inicial e o mês final. O painel mostra o valor corrigido, a inflação do período e a média por ano, compara IPCA, INPC e IGP-M e permite baixar o cálculo mês a mês.

## Regra

O valor é multiplicado por 1 + a taxa de cada mês, do inicial ao final, com os dois incluídos. É a [regra da Calculadora do Cidadão](https://www4.bcb.gov.br/pec/correcao/metodologiaInd.asp?frame=1), do Banco Central. Em 24 de dezembro de 2026, os fatores foram comparados com os da calculadora oficial em três períodos por índice.

| Período | IPCA | INPC |
|---|---|---|
| 01/2020 a 12/2020 | 1,0451734 | 1,0544733 |
| 07/1994 a 11/2026 | 9,0220030 | 9,2231906 |
| 12/2009 a 01/2010 | 1,0112278 | 1,0112211 |

IPCA e INPC coincidiram nas sete casas publicadas. No IGP-M, o Banco Central usa o índice com mais casas decimais. A diferença foi de cerca de 0,02% entre 1994 e 2026.

A página **Nominal e real** compara o nível de preços de dois meses e, por isso, não inclui a inflação do mês de origem. Os dois resultados podem diferir em um mês de inflação.

## Limites

- O cálculo não inclui juros, multa nem impostos.
- Contratos e decisões judiciais podem usar outro índice ou outra regra para os meses.
- O período começa em julho de 1994, com o real.

## Dados

De 2010 em diante, as taxas vêm da coleta diária do catálogo (SGS 433, 188 e 189). Os meses de julho de 1994 a dezembro de 2009 ficam em `web/src/inflation-history.js`. São meses encerrados e não precisam de atualização. O cálculo para no último mês divulgado e não projeta inflação.
