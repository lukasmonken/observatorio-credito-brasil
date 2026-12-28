# PIB dos estados

Em **Comparações → PIB dos estados**, escolha um estado e um ano. A tela mostra o PIB, a parte no PIB do Brasil, o PIB por habitante, as atividades e a lista dos 27 estados.

## Fonte

IBGE, Sistema de Contas Regionais, pesquisa 10060 da API de pesquisas. A consulta traz o ano de 2024, que a tabela 5938 (PIB dos municípios) ainda não tinha em 28/12/2026.

A série começa em 2014. Em 2013, a soma dos estados fica 0,3% abaixo do PIB nacional revisado. As atividades completas existem desde 2022.

## Cálculos

- **Brasil:** soma dos 27 estados.
- **Parte no PIB do Brasil:** PIB do estado ÷ soma dos estados.
- **PIB por habitante do Brasil:** soma dos PIBs ÷ soma das populações usadas em cada estado (PIB ÷ PIB por habitante).
- **Atividades:** valor adicionado da atividade ÷ soma das 12 atividades. Impostos sobre produtos ficam fora.

## População

O PIB por habitante serve para comparar estados no mesmo ano, não para acompanhar a evolução. A fonte usa o Censo em 2022 e 2023 e as estimativas anuais nos demais anos. No Rio de Janeiro, a população implícita cai 8,1% em 2022 e sobe 7,3% em 2024. Por isso a tela não tem histórico do PIB por habitante.

## Coleta

`python scripts/update_state_gdp.py` grava `data/extensions/state_gdp.json`. A rotina `update-extensions.yml` consulta a fonte às segundas, quartas e sextas. Um ano novo entra quando os 27 estados têm PIB e PIB por habitante e o PIB nacional do mesmo ano já existe na tabela 6784. A coleta é recusada se:

- a soma dos estados diferir mais de 1% do PIB nacional;
- a soma das atividades diferir mais de R$ 10 milhões do total do estado;
- faltar um ano, um estado ou uma atividade já publicada.

Uma atividade pode ter valor negativo pequeno, quando os custos passam da produção.

## Conferência de 28/12/2026

De 2014 a 2024, a soma dos estados difere do PIB nacional em até R$ 2 milhões por ano, por arredondamento.

O código está em `web/src/state-gdp.js` e `observatorio/state_gdp.py`.
