# Concessões de crédito

Em [Juros e crédito → Concessões de crédito](https://lukasmonken.github.io/observatorio-credito-brasil/#credit?v=1&credit-view=concessions), escolha o total, pessoas físicas (PF) ou pessoas jurídicas (PJ). As concessões medem o valor das novas operações contratadas no mês, com recursos livres e direcionados. O saldo da carteira é um estoque de operações ainda em aberto.

## Como interpretar o mês

| Pergunta | Medida |
|---|---|
| Quanto foi contratado? | Volume mensal original publicado pelo Banco Central (BCB). |
| Qual foi o ritmo médio por dia útil? | Volume mensal original dividido pelo número de dias úteis financeiros do mês. |
| Como o mês se compara ao anterior após o ajuste sazonal? | Variação mensal da série ajustada pelo BCB para o segmento escolhido. |

Em fevereiro de 2026, as concessões totais somaram R$ 610.505 milhões em 18 dias úteis. Em março, foram R$ 742.227 milhões em 22 dias úteis. **O volume mensal subiu 21,58% e a média por dia útil caiu 0,53%.** A média leva em conta a duração do mês e ainda pode refletir padrões sazonais.

Em outubro de 2026, o total original de R$ 703.931 milhões dividido por 21 dias úteis resultou em R$ 33.520,52 milhões por dia útil. O total com ajuste sazonal divulgado pelo BCB foi de R$ 727.542 milhões no mês. O ajuste considera padrões recorrentes e efeitos de calendário. A comparação entre essas medidas, por si só, não identifica as causas da variação.

## Séries e unidades

O [quadro 1 da Nota Técnica 51 do BCB](https://www.bcb.gov.br/content/publicacoes/notastecnicas/NT_51_Dstat_Dimob_agosto_2019.pdf#page=7) identifica os pares de séries do SGS. A [tabela 3 da divulgação de novembro de 2026](https://www.bcb.gov.br/content/estatisticas/hist_estatisticasmonetariascredito/202611_Tabelas_de_estatisticas_monetarias_e_de_credito.xlsx) apresenta os mesmos códigos com valores arredondados em bilhões de reais. As séries mensais do SGS começam em março de 2011 e usam milhões de reais correntes.

| Segmento | Original | Com ajuste sazonal |
|---|---|---|
| Total | [20631](https://dadosabertos.bcb.gov.br/dataset/20631-concessoes-de-credito---total) | [24439](https://dadosabertos.bcb.gov.br/dataset/24439-concessoes-de-credito-sazonalmente-ajustadas---total) |
| Pessoas físicas | [20633](https://dadosabertos.bcb.gov.br/dataset/20633-concessoes-de-credito---pessoas-fisicas---total) | [24441](https://dadosabertos.bcb.gov.br/dataset/24441-concessoes-de-credito-sazonalmente-ajustadas---pessoas-fisicas---total) |
| Pessoas jurídicas | [20632](https://dadosabertos.bcb.gov.br/dataset/20632-concessoes-de-credito---pessoas-juridicas---total) | [24440](https://dadosabertos.bcb.gov.br/dataset/24440-concessoes-de-credito-sazonalmente-ajustadas---pessoas-juridicas---total) |

Use a série 24439 para o total ajustado. O BCB ajusta os agregados separadamente, de modo que a soma das séries ajustadas de PF e PJ pode divergir do total oficial. Todos os valores continuam em preços correntes após o ajuste sazonal.

## Calendário financeiro

A contagem segue o [calendário da ANBIMA](https://www.anbima.com.br/feriados/feriados.asp). Conta de segunda a sexta, excluindo os feriados nacionais, a segunda e a terça de Carnaval, a Sexta-feira da Paixão e Corpus Christi. O dia 20 de novembro entra na lista nacional a partir de 2024. O último dia útil financeiro do ano conta mesmo sem atendimento bancário ao público. Feriados municipais ficam fora do cálculo.

Na conferência inicial, os 3.935 dias úteis dos 188 meses entre março de 2011 e outubro de 2026 coincidiram com as datas de observação da [Selic diária, SGS 11](https://dadosabertos.bcb.gov.br/dataset/11-taxa-de-juros---selic). A conferência usa apenas as datas. O valor da taxa não entra no cálculo das concessões.

## Comparações e revisões

As variações mensal e anual comparam cada medida ao mês anterior e ao mesmo mês do ano anterior. Ausência de um dos valores ou base igual a zero deixa a variação sem resultado. Os acumulados somam os volumes originais desde janeiro ou nos últimos 12 meses até a referência. Cada soma exige todos os meses da janela, inclusive os anteriores ao início visível do gráfico.

O BCB pode revisar o histórico, inclusive ao atualizar o ajuste sazonal. A coleta consulta novamente todo o período das seis séries. Para preservar o recorte consultado, baixe a tabela em CSV ou a imagem do gráfico. O **Explorador de indicadores** permite consultar as séries individualmente e exportar também em Excel.
