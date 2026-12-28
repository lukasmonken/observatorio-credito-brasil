# Vendas do comércio por estado

Em **Comparações → Vendas do comércio**, escolha um estado e um mês. A tela mostra a variação das vendas do varejo, a lista dos 27 estados e o histórico desde 2000.

## Fonte

IBGE, Pesquisa Mensal de Comércio, tabela 8880 (varejo, 2022 = 100). Cobre empresas com 20 ou mais pessoas ocupadas. Veículos, material de construção e atacado de alimentos ficam fora: o IBGE os acompanha no varejo ampliado.

## Cálculos

- **12 meses:** vendas dos 12 meses até o mês escolhido ÷ vendas dos 12 meses anteriores.
- **No ano:** de janeiro ao mês escolhido ÷ mesmos meses do ano anterior.
- **1 ano antes:** o mês ÷ o mesmo mês do ano anterior.
- **1 mês antes:** o mês ÷ o anterior, com o índice sem as variações que se repetem todo ano, como o Natal.
- **Valor vendido:** a mesma conta de 12 meses com a receita nominal, que inclui a alta dos preços.

Vendas são o volume, sem o efeito dos preços. A pesquisa informa índices, e não valores em reais. Por isso, ela diz quanto cada estado cresceu, mas não qual vende mais.

## Coleta

`python scripts/update_state_retail.py` grava `data/extensions/state_retail.json`. A rotina `update-extensions.yml` consulta a fonte às segundas, quartas e sextas. A coleta é recusada se:

- faltar um mês, um estado ou uma medida;
- a variação em 12 meses de qualquer estado e mês diferir da publicada pelo IBGE, além do arredondamento;
- a variação do Brasil ficar fora do intervalo entre o menor e o maior estado;
- o último mês for anterior ao já publicado.

## Conferência de 28/12/2026

As quatro variações foram recalculadas para os 27 estados e o Brasil, de janeiro de 2002 a outubro de 2026, e comparadas com as que o IBGE publica: 8.344 valores em cada medida. A maior diferença foi de 0,05 ponto, que é o arredondamento de uma casa decimal.

O código está em `web/src/state-retail.js` e `observatorio/state_retail.py`.
