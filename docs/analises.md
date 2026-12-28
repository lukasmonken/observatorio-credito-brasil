# Contexto histórico e valores reais

## Contexto histórico

Na [Visão geral](https://lukasmonken.github.io/observatorio-credito-brasil/#overview), selecione o indicador em **Evolução dos indicadores**. No [Explorador](https://lukasmonken.github.io/observatorio-credito-brasil/#explorer), selecione também uma transformação e um período. **Contexto histórico** resume a posição da observação final e abre a mínima, a média aritmética simples, a máxima e o percentil.

A janela padrão de dez anos termina na última referência do gráfico. É possível usar um ou cinco anos ou todo o recorte. A janela de dez anos comporta até 120 referências mensais ou 40 trimestrais. O painel informa a cobertura efetiva. Cada observação válida tem o mesmo peso. Lacunas ficam de fora. Sem um valor final válido ou com menos de duas observações comparáveis, o painel informa a limitação.

O percentil é a porcentagem das observações com valor estritamente inferior ao da última referência, incluindo a última observação no total. Em uma amostra de cinco valores iguais a 1, 2, 2, 3 e 2, a leitura final supera um dos cinco valores. Seu percentil é 20. Um empate não conta como valor inferior. Os extremos indicam a ocorrência mais recente. A classificação é descritiva e não indica se o resultado é favorável.

As comparações do acumulado no ano usam apenas o mesmo mês de cada ano. Os trimestres móveis da PNAD são identificados pelo intervalo completo. As taxas de inadimplência do catálogo seguem a [mudança contábil de janeiro de 2025](../web/src/credit-context.js). Para leituras sob a nova regra, excluímos as observações anteriores e as médias ou diferenças que ainda usam meses da regra anterior. O gráfico mantém a série completa.

## Nominal e real

Em [Comparações → Nominal e real](https://lukasmonken.github.io/observatorio-credito-brasil/#comparison?v=1&comparison-view=money), escolha saldos ou concessões de crédito com transformação real do catálogo ou uma das 13 rubricas mensais do [Governo Central](contas-publicas.md). A aba começa pelos últimos 60 meses disponíveis. O gráfico usa o mesmo eixo para as duas linhas. A série nominal preserva os preços correntes. A série real converte cada mês ao poder de compra do mês-base indicado na tela.

A base usa o IPCA mensal do IBGE distribuído pelo BCB, série SGS 433. Para cada mês, multiplicamos o valor nominal pela razão entre o índice de preços no mês-base e o índice de preços no mês observado. O índice encadeia os fatores mensais de inflação. O mês-base é o da publicação e permanece fixo ao alterar o período exibido. Uma lacuna interrompe o encadeamento. Só entram os meses cobertos pelo índice.

O crédito usa os valores reais calculados no [processamento em Python](../observatorio/transform.py). O Tesouro usa o mesmo cálculo sobre cada fluxo mensal, diretamente no navegador. Os testes confrontam a razão de preços com os valores de todas as séries de crédito elegíveis. O painel exclui os valores que já vêm deflacionados, a cotação do dólar, os valores em moeda estrangeira e as concessões com ajuste sazonal.

A variação em 12 meses compara o valor com o do mesmo mês do ano anterior. A comparação preserva a base anterior ao início do recorte. Ela exige um denominador positivo e um valor final não negativo. A diferença em reais admite mudanças de sinal. Para o resultado primário, use a diferença em reais ou os valores mensais. O CSV inclui unidades, fonte, identificador da série, mês-base e versão da coleta.

Os dois recursos utilizam os dados já publicados. Os filtros são compartilháveis e os cálculos acompanham as atualizações e revisões de cada fonte.

## Médias por período

A tabela **Médias por período** aparece em Juros e crédito, Juros por modalidade, Emprego com carteira, Pix e Setor externo e câmbio. Mostra o último mês e as médias de 3, 6 e 12 meses, com o mesmo peso para cada mês. Se faltar um mês, a média não aparece. Nos juros ao ano, a conta usa a taxa mensal equivalente e devolve o resultado ao ano. Saldos de fim de mês, como as reservas, ficam fora. O código está em `web/src/period-averages.js`.
