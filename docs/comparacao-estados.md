# Comparação entre estados

Em **Comparações → Estados**, escolha dois estados e um trimestre. A tabela mostra desocupação, inadimplência das famílias e das empresas e saldo de crédito, ao lado do Brasil. O gráfico compara a inadimplência das famílias desde 2012. **Ver os 27 estados** e o CSV trazem todos.

## Período

A desocupação é a média do trimestre civil (IBGE, PNAD Contínua, [tabela 4099](https://sidra.ibge.gov.br/tabela/4099)). O crédito é o do último mês do mesmo trimestre ([crédito por estado](credito-por-estado.md), BCB/SGS). Só aparecem os trimestres com as duas fontes. A janela segue os oito trimestres da base de desocupação.

## Posição

A posição vai do maior para o menor valor entre os 27 estados. Empates dividem a mesma posição. O 1º lugar não significa melhor nem pior.

## Limites

- A desocupação é uma estimativa por amostra. Diferenças pequenas podem não ser reais.
- O saldo está em reais da época e não considera o tamanho da população.
- A inadimplência tem a [mudança contábil de janeiro de 2025](credito-por-estado.md).
- Medidas altas ou baixas ao mesmo tempo não mostram que uma causa a outra.

A tela usa bases já coletadas e não precisa de rotina própria. O código está em `web/src/compare-states.js`.
