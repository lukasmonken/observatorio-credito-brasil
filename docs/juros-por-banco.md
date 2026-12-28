# Juros por banco

Em **Instituições financeiras → Juros por banco**, escolha para quem é o crédito e o tipo de empréstimo. A tabela lista as instituições da menor para a maior taxa. **Ver um banco** mostra a posição de uma instituição em todos os tipos em que ela aparece. O CSV traz todas as taxas da coleta.

## Como interpretar

Cada taxa é a média do que a instituição cobrou nas operações do período, ponderada pelo valor contratado. Segundo o [Banco Central](https://dadosabertos.bcb.gov.br/dataset/taxas-de-juros-de-operacoes-de-credito), ela representa o custo efetivo médio e inclui encargos fiscais e operacionais. Não é uma oferta. A taxa de cada cliente varia com garantia, prazo, entrada e histórico.

- Uma taxa muito baixa ou muito alta pode vir de poucas operações ou de promoções. A fonte não informa a quantidade nem o valor das operações.
- A **taxa do meio** é a mediana entre as instituições. Ela não considera o tamanho de cada uma e não é a média do mercado.
- Taxas iguais dividem a mesma posição.
- Uma instituição ausente não fez a operação no período ou não enviou a informação no prazo.
- Empresas do mesmo grupo aparecem separadas, com os nomes da fonte.

Os [juros por modalidade](aberturas-credito.md#juros) são médias mensais do sistema, de outra estatística do Banco Central. Os valores não precisam coincidir.

## Períodos e recorte

A maioria das modalidades cobre cinco dias úteis, com divulgação cerca de duas semanas depois. O crédito para imóveis cobre um mês. O [Banco Central](https://dadosabertos.bcb.gov.br/dataset/taxas-de-juros-de-operacoes-de-credito) informa um prazo habitual de 14 dias úteis para atualizar as taxas. São 17 modalidades: 11 para pessoas físicas e seis para empresas. As taxas são prefixadas, exceto nos imóveis, em que o painel usa os contratos corrigidos pela Taxa Referencial (TR), a forma com mais instituições. Ficam fora as modalidades com poucas instituições e as versões pós-fixadas para empresas.

## Escolha do período

O campo **Período** traz a coleta mais recente, o mês em andamento, o último mês completo, as médias de 2, 3, 6 e 12 meses completos e qualquer mês desde janeiro de 2018. O resumo, a tabela, a tela de um banco e o CSV seguem a escolha. O gráfico mostra a evolução mensal da taxa do meio e do banco escolhido.

- **Média do mês:** todos os períodos de cinco dias úteis que cabem inteiros no mês, com o mesmo peso. A fonte publica um período para cada dia útil.
- **Média de vários meses:** médias mensais com o mesmo peso. Se a instituição não tem dados em algum mês, vale a média dos outros, e a tabela mostra em quantos ela aparece.
- A média é feita com as taxas ao mês e depois convertida ao ano. A fonte não informa o volume de cada período, por isso ele não entra na conta.
- O mês fecha quando sai um período que termina no mês seguinte, cerca de duas semanas depois. Até lá, aparece como mês em andamento e não entra nas médias nem no gráfico.
- As calculadoras continuam com a taxa mais recente.

## Atualização

`python scripts/update_bank_rates.py` consulta a [API de taxas de juros](https://olinda.bcb.gov.br/olinda/servico/taxaJuros/versao/v2/documentacao) e grava `data/extensions/bank_rates.json`. A rotina `update-extensions.yml` executa a coleta às segundas, quartas e sextas.

A coleta exige as 17 modalidades, sem instituição repetida, com taxa mensal e anual compatíveis entre si. Ela recusa um período anterior ao publicado e uma queda de mais da metade das taxas. Em caso de falha, o site mantém a última versão válida. Esse arquivo guarda somente o período mais recente.

`python scripts/update_bank_rates_history.py` mantém o histórico em `data/extensions/bank_rates_history.json`, na mesma rotina. Cada coleta relê os três últimos meses e guarda os anteriores. A API tem dados desde 2012. O site começa em 2018. A coleta recusa períodos ausentes, taxas repetidas ou incoerentes e perda de cobertura.
