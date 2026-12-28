# Retrato do estado

Em **Comparações → Retrato do estado**, escolha um estado. O painel reúne renda, trabalho, crédito, custo de construção e preços de imóveis, ao lado do Brasil e com a posição entre os 27 estados.

## Fontes

| Medida | Fonte | Período |
|---|---|---|
| Renda média do trabalho | IBGE, PNAD Contínua, [tabela 6472](https://sidra.ibge.gov.br/tabela/6472) | Trimestre |
| Desocupação e subutilização | IBGE, tabela 4099 | Trimestre |
| Informalidade | IBGE, tabela 8529 | Trimestre |
| Crédito e inadimplência | [Crédito por estado](credito-por-estado.md), Banco Central | Último mês do trimestre |
| Custo de construção | SINAPI, IBGE | Último mês |
| Venda e aluguel | [FipeZAP](habitacao.md), nas cidades acompanhadas | Último mês |

O retrato usa o trimestre mais recente que existe em todas as fontes trimestrais e no crédito.

## Renda

É o rendimento médio mensal habitual em todos os trabalhos, antes dos descontos. Aposentadorias e benefícios ficam fora. O IBGE recalcula a série inteira para os preços do último trimestre, então valores antigos mudam a cada divulgação.

A tabela 5436, com o mesmo indicador por sexo, não traz oito trimestres de 2020 a 2022. Por isso a coleta usa a 6472. As duas foram iguais em todos os pontos comuns em 28/12/2026.

`python scripts/update_state_income.py` grava `data/extensions/state_income.json`. A rotina `update-extensions.yml` executa a coleta às segundas, quartas e sextas. A validação exige os 27 estados, trimestres contínuos e média do Brasil entre o menor e o maior estado.

## Limites

- Trabalho e renda são estimativas por amostra. Diferenças pequenas podem não ser reais.
- O 1º lugar indica o maior valor, não o melhor.
- O FipeZAP não acompanha cidades do Acre, Amapá, Rondônia, Roraima e Tocantins.
- O emprego com carteira por estado não está no retrato, porque a base coletada é nacional.

O código está em `web/src/state-portrait.js`.
