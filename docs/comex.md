# Comércio de bens por parceiro e produto

Em **Setor externo e câmbio → Comércio por parceiro e produto**, selecione um parceiro e um grupo de produtos. O mês escolhido vale para o resumo e a composição. O gráfico e o CSV do histórico cobrem os 24 meses encerrados mais recentes do [Comex Stat, MDIC](https://comexstat.mdic.gov.br/pt/geral). Os arquivos CSV usam dólares FOB inteiros. A tela exibe milhões de dólares correntes.

## Cobertura e leitura

- As exportações usam o país de destino e as importações, o de origem. O saldo é a diferença entre os dois fluxos. O valor FOB exclui frete e seguro internacionais.
- O painel destaca os 12 maiores parceiros pela soma dos dois fluxos nos 24 meses. Todos os outros entram em “Demais parceiros”. A seleção de países pode mudar a cada edição. Dentro de cada edição ela é constante no histórico.
- Cada produto representa um capítulo do Sistema Harmonizado (SH2). O detalhamento soma o valor FOB de todos os países para cada capítulo. “Diferença sem capítulo” registra, por parceiro, mês e fluxo, o total do parceiro menos a soma de seus capítulos. Não se atribui esse resíduo a um produto específico.
- O MDIC parte dos [registros de comércio exterior](https://www.gov.br/mdic/pt-br/assuntos/comercio-exterior/estatisticas/base-de-dados-bruta). O BCB considera a transferência de propriedade econômica entre residentes e não residentes. Uma mercadoria pode cruzar a fronteira sem mudar de dono. Consulte a [conciliação do BCB](https://www.bcb.gov.br/content/estatisticas/hist_estatisticassetorexterno/202108_Texto_de_estatisticas_do_setor_externo.pdf#page=6) antes de comparar os totais.

## Coleta e verificação

`python scripts/update_comex.py` consulta a [edição mais recente](https://api-comexstat.mdic.gov.br/general/dates/updated). Se a data de publicação e a referência continuam iguais, preserva o arquivo sem refazer as consultas. A opção `--refresh` força uma nova conferência.

A coleta usa a [API pública do MDIC](https://api-comexstat.mdic.gov.br/docs), rota `POST /general?language=pt`, com `flow` igual a `export` ou `import`, `monthDetail` verdadeiro, métrica `metricFOB` e sem filtros. As consultas separam os anos e limitam o cruzamento de país e capítulo a quatro meses por lote. A API aplica o intervalo de meses a cada ano consultado.

Antes de substituir [comex.json](../data/extensions/comex.json), o coletor compara o cruzamento com consultas independentes por capítulo, parceiro e Brasil. Os totais mensais devem fechar ao dólar. Diferenças sem capítulo negativas ou acima de 0,1% do fluxo nacional no mês impedem a publicação. Esse limite é uma verificação do Observatório. A rotina tenta cada requisição até três vezes e conserva a última base válida se houver falha, mudança de edição durante a coleta ou retrocesso da fonte.

Cada linha de `series` guarda o nome do parceiro, o código SH2 e os pares de exportações e importações na ordem de `months`. `NA` identifica a diferença sem capítulo. Os totais nacionais de controle ficam em `totals`.

Na edição de 04/12/2026, a janela cobriu dezembro de 2024 a novembro de 2026, com 96 capítulos. Em novembro de 2026, os totais foram US$ 35.035.848.145 de exportações e US$ 27.372.113.542 de importações. Destas, US$ 6.190 constavam na consulta por parceiro e ficaram fora da soma por capítulos.
