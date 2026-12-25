# Comparação entre países

Em **Comparações → Países**, escolha o indicador, o ano e o grupo de países. A tabela ordena do maior para o menor valor e o histórico compara o Brasil com dois países. O CSV traz todos os indicadores e países desde 2000.

## Fonte

Todos os dados vêm da [API do Banco Mundial](https://datahelpdesk.worldbank.org/knowledgebase/topics/125589), que reúne estatísticas oficiais de cada país.

| Indicador | Código | Observação |
|---|---|---|
| Inflação | FP.CPI.TOTL.ZG | Média do ano sobre a média do ano anterior. Difere do IPCA acumulado no ano |
| Crescimento do PIB | NY.GDP.MKTP.KD.ZG | Descontada a inflação |
| PIB por pessoa | NY.GDP.PCAP.PP.KD | Paridade do poder de compra, dólares internacionais de 2021 |
| Desemprego | SL.UEM.TOTL.ZS | Estimativa da OIT. Pode diferir da PNAD Contínua |
| Crédito ao setor privado | FS.AST.PRVT.GD.ZS | Em relação ao PIB |
| Inadimplência bancária | FB.AST.NPER.ZS | As regras mudam entre os países |

## Como interpretar

- Os dados são anuais e têm meses de atraso. Não servem para acompanhar a conjuntura.
- A posição vale só dentro da lista de 21 economias. Ficar em primeiro não é, por si só, bom nem ruim.
- A zona do euro inclui a Alemanha. O Banco Mundial não publica a inadimplência da zona do euro.
- O ano inicial é o mais recente com dado do Brasil e de pelo menos dois terços dos países.

**Juros ficaram fora.** O Banco Mundial só tem a taxa de empréstimos, com conceitos diferentes entre os países e sem dados recentes de várias economias avançadas.

## Atualização

`python scripts/update_world.py` grava `data/extensions/world.json`. A rotina `update-extensions.yml` executa a coleta às segundas, quartas e sextas. A coleta exige todos os países e indicadores, um dado do Brasil nos últimos quatro anos e valores plausíveis. Ela recusa uma perda de mais de 5% dos valores já publicados. Em caso de falha, o site mantém a última versão válida.
