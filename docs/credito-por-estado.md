# Crédito por estado

Em **Composição do crédito → Crédito por estado**, escolha famílias, empresas ou os dois juntos e o mês de referência. A tabela mostra a inadimplência e o saldo das 27 unidades da Federação. Clique em um cabeçalho para mudar a ordem. O histórico compara um estado ou região com o Brasil.

## Como interpretar

- **Saldo** é o total que falta pagar no fim do mês, em reais correntes. O crescimento em 12 meses não desconta a inflação.
- **Inadimplência** é a parte do saldo em operações com atraso acima de 90 dias.
- Estados mais populosos tendem a ter saldo maior. O saldo não mede o endividamento de cada pessoa.
- **Brasil** é a soma dos 27 estados. A inadimplência é ponderada pelo saldo. O resultado difere um pouco das séries nacionais 20539 a 20541 e 21082 a 21084, usadas em Juros e crédito.
- Uma [mudança contábil](https://www.bcb.gov.br/content/ri/relatorioinflacao/202509/rpm202509b6p.pdf) em janeiro de 2025 afeta a comparação da inadimplência entre períodos.

## Séries

São 192 séries mensais do SGS, desde janeiro de 2012. Dentro de cada bloco, os estados seguem a ordem alfabética do nome.

| Recorte | Saldo dos estados | Saldo das regiões | Inadimplência dos estados | Inadimplência das regiões |
|---|---|---|---|---|
| Pessoas físicas | 14002 a 14028 | 14083 a 14087 | 15861 a 15887 | 15888 a 15892 |
| Empresas | 14029 a 14055 | 14088 a 14092 | 15893 a 15919 | 15920 a 15924 |
| Total | 14056 a 14082 | 14093 a 14097 | 15925 a 15951 | 15952 a 15956 |

Os nomes das 192 séries foram conferidos no serviço do SGS em 23 de dezembro de 2026. A fonte tem dados desde 2004. O painel começa em 2012 porque, em alguns meses de 2004 a 2006, a inadimplência total não corresponde à média de famílias e empresas.

## Atualização

`python scripts/update_credit_states.py` grava `data/extensions/credit_states.json`. A rotina `update-extensions.yml` baixa todas as séries às segundas. Às quartas e sextas, ela consulta primeiro o saldo das cinco regiões e só baixa o restante se algo mudou.

Em todos os meses, a coleta confere se famílias e empresas somam o total e se os estados somam a região, no saldo e na inadimplência. As diferenças aceitas cobrem apenas o arredondamento da fonte. Em caso de falha, o site mantém a última versão válida.
