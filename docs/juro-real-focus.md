# Juro real ex-ante

Em **Juros e crédito → [Juro real ex-ante](https://lukasmonken.github.io/observatorio-credito-brasil/#credit?v=1&credit-view=focus)**, o Observatório estima quanto a Selic projetada renderia acima da inflação nos **12 meses completos seguintes** ao mês da pesquisa. O cenário usa a mesma data de pesquisa e o mesmo período para juros e preços.

## Exemplo de 11/12/2026

Na data da pesquisa, a meta Selic era de 13,75% ao ano. Para janeiro a dezembro de 2027, as projeções mantinham essa taxa até a quarta decisão do Copom. A tabela mostra quantos dos 251 dias úteis do período entram no cálculo com cada taxa.

| Meta Selic projetada ao ano | Dias úteis |
| --- | ---: |
| 13,75% | 148 |
| 13,50% | 34 |
| 13,25% | 24 |
| 13,00% | 45 |

O juro nominal acumulado de **13,4763127%** e o IPCA acumulado de **5,23503362%** resultam em **7,83130751% de juro real** no período. O cálculo usa os valores sem arredondamento intermediário.

## Como reproduzir

1. **Pesquisa.** Desde janeiro de 2010, selecione a última data comum de cada mês nas séries de [Selic por reunião](https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/ExpectativasMercadoSelic?$filter=Indicador%20eq%20%27Selic%27%20and%20Data%20eq%20%272026-12-11%27%20and%20baseCalculo%20eq%200&$format=json) e [IPCA mensal](https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/ExpectativaMercadoMensais?$filter=Indicador%20eq%20%27IPCA%27%20and%20Data%20eq%20%272026-12-11%27%20and%20baseCalculo%20eq%200&$format=json). As consultas mostram o exemplo acima. Use a coluna `Mediana` e a [base de cálculo do BCB](https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/documentacao) de 30 dias (`baseCalculo=0`).
2. **Trajetória da Selic.** Parta da [meta vigente na data da pesquisa](https://www.bcb.gov.br/api/servico/sitebcb/historicotaxasjuros). Para cada reunião ordinária a partir dessa data, aplique a mediana projetada desde o primeiro dia útil após a decisão. Inclua reuniões do próprio mês da pesquisa, pois elas podem alterar a taxa de partida.
3. **Acumulação.** Converta os percentuais em decimais. Para cada [dia útil financeiro](https://www.anbima.com.br/feriados/feriados.asp) da janela, use o fator `(1 + meta anual)^(1/252)`. O produto desses fatores dá `1 + juro nominal`. O produto dos 12 fatores `1 + IPCA mensal` dá `1 + inflação`.
4. **Juro real.** Aplique a relação de Fisher, `(1 + juro nominal) / (1 + inflação) − 1`. Multiplique o resultado por 100 para exibi-lo em percentual.

## Calendário do Copom

As referências de R1 a R8 correspondem às oito reuniões ordinárias de cada ano. A decisão ocorre no segundo dia de cada reunião da [agenda do BCB](https://www.bcb.gov.br/api/servico/sitebcb/calendario/anual?inicioAgenda=%272027-01-01%27&fimAgenda=%272027-12-31%27&lista=Reuni%C3%B5es%20do%20Copom). Para 2027, as datas constam do [Comunicado nº 45.452](https://www.bcb.gov.br/estabilidadefinanceira/exibenormativo?numero=45452&tipo=Comunicado).

O Observatório usa a agenda oficial do ano seguinte a partir de julho do ano da pesquisa, ou de novembro nas pesquisas de 2010 e 2011. Antes desse corte, estima cada decisão do ano seguinte somando 52 semanas à data da reunião correspondente do ano da pesquisa. O painel sinaliza os cenários que usam datas estimadas.

## Focus e resultados

Em **Juros e crédito → [Focus × realizado](https://lukasmonken.github.io/observatorio-credito-brasil/#credit?v=1&credit-view=focus-actual)**, escolha o indicador e um horizonte de 1, 3, 6 ou 12 meses. Os filtros e o eixo horizontal identificam o mês final do período avaliado. Cada ponto usa a última pesquisa mensal comum às duas séries do [Focus](https://dadosabertos.bcb.gov.br/dataset/expectativas-mercado) no mês situado exatamente esse número de meses antes. Todas as projeções de um mesmo ponto vêm dessa pesquisa.

Ao escolher **março de 2024** como último resultado no horizonte de **três meses**, por exemplo, o painel recupera a pesquisa de dezembro de 2023. A janela vai de janeiro a março de 2024.

| Indicador | Projeção calculada pelo Observatório | Realizado |
| --- | --- | --- |
| IPCA acumulado | Composição das medianas de inflação mensal para janeiro, fevereiro e março, em %. | Composição das variações mensais desses mesmos meses, divulgadas pelo [IBGE via SGS 433](https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados?formato=json&dataInicial=01%2F01%2F2024&dataFinal=31%2F03%2F2024). |
| Meta Selic no fim do mês | Meta projetada no último dia útil de março, em % ao ano, seguindo a trajetória por reunião descrita acima. A taxa anterior vale até o dia da decisão, inclusive. | Última meta disponível no mês concluído, obtida da [série SGS 432](https://dadosabertos.bcb.gov.br/dataset/432-taxa-de-juros---meta-selic-definida-pelo-copom). |

O IPCA acumulado em percentual corresponde a `100 × (produto dos fatores mensais − 1)`, com cada fator igual a `1 + taxa mensal / 100`. A composição das medianas mensais pode diferir da mediana das projeções acumuladas individuais. A Selic compara duas taxas anuais na mesma data de referência. Aqui o horizonte indica a distância até o fechamento, sem acumular rendimentos.

O painel calcula **diferença = realizado − projeção**, em pontos percentuais (p.p.). A diferença média mantém os sinais. O erro absoluto médio considera os módulos das diferenças. Ambos usam apenas pares completos no intervalo selecionado, sem arredondamento intermediário. Uma lacuna no IPCA invalida as janelas que dependem daquele mês. Para a meta Selic, basta o fechamento correspondente. A ausência de resultado nunca desloca uma pesquisa para outro mês.

Os resultados usam a versão publicada no momento da consulta. As expectativas são reconstruídas a partir de medianas históricas, com a meta inicial vigente na pesquisa. A tabela sinaliza os fechamentos em anos cuja agenda precisou ser estimada. Alterações posteriores do calendário e revisões das séries podem mudar o histórico. As janelas de IPCA com mais de um mês se sobrepõem e as diferenças sucessivas podem refletir os mesmos eventos.

O CSV registra data da pesquisa, início e fim da janela, mês do resultado (representado pelo dia 1), horizonte, projeção, resultado, diferença, unidade, fontes e identificação da coleta. Na meta Selic, inclui também o uso de agenda estimada.

## Leitura e atualização

Acumular as medianas mensais pode produzir um valor diferente da [mediana da inflação acumulada divulgada pelo BCB](https://www.bcb.gov.br/content/controleinflacao/Documents/Expectativas_mercado/FAQ13-Expectativas-de-Mercado.pdf#page=14). O juro real é um cenário do Observatório. O cálculo combina projeções agregadas e não mede a mediana dos juros reais esperados pelos participantes do Focus. Isoladamente, o resultado não indica se a política monetária é restritiva ou expansionista.

A cada mês, a janela avança um mês. A variação entre dois pontos pode refletir tanto revisões das expectativas quanto a mudança de período. A observação do mês corrente é preliminar. A [coleta pelo GitHub Actions](../.github/workflows/update-focus.yml) está agendada de segunda a sexta-feira às 16h21 de Brasília. O [arquivo de projeções](../data/focus/expectations.json) é atualizado apenas quando os dados mudam e passam pelas verificações.

Se o serviço do BCB ficar indisponível após três tentativas de consulta, o GitHub aguarda um minuto e repete a coleta completa uma única vez. Se a falha persistir ou houver inconsistência nos dados, a publicação é interrompida e o painel conserva a última versão validada.
