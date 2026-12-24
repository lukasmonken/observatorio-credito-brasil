# Informalidade e subutilização

Em **Trabalho e renda → Informalidade e subutilização**, o painel mostra três medidas da PNAD Contínua do IBGE, no Brasil e nos 27 estados.

| Medida | O que conta | Total usado na taxa | Tabela do Brasil | Tabela dos estados |
|---|---|---|---|---|
| Informalidade | Pessoas ocupadas sem carteira, sem CNPJ ou em ajuda à família sem salário | Pessoas ocupadas | 8513 | 8529 |
| Subutilização | Pessoas sem trabalho, com menos horas do que gostariam ou na força de trabalho potencial | Força de trabalho ampliada | 6441 | 4099 |
| Desalento | Pessoas que gostariam de trabalhar, mas desistiram de procurar | Força de trabalho ou desalentada | 6807 | 6813 |

O número de pessoas vem das tabelas 8501 e 6438.

## Períodos

- **Brasil:** trimestres móveis desde março de 2012. A informalidade começa em dezembro de 2015.
- **Estados e regiões:** trimestres do ano desde o 4º de 2015.
- O IBGE não publica a subutilização dos trimestres terminados em outubro e novembro de 2015. O gráfico mantém o intervalo vazio.

## Como interpretar

- Cada taxa usa um total diferente. Não some as três. Quem está em desalento também conta na subutilização.
- São estimativas por amostra, sem ajuste sazonal. Diferenças pequenas podem não ser reais.

## Atualização

`python scripts/update_informality.py` grava `data/extensions/informality.json`. A rotina `update-extensions.yml` executa a coleta às segundas, quartas e sextas. A coleta usa a API de Agregados e, se ela falhar, a API SIDRA.

Antes de gravar, a rotina confere os períodos, as 33 localidades e se cada taxa sai do número de pessoas publicado, com tolerância para o arredondamento. Em caso de falha, o site mantém a última versão válida.

Em 24 de dezembro de 2026, os valores do trimestre terminado em outubro foram comparados com a divulgação: subutilização de 12,7% (14,5 milhões de pessoas) e desalento de 2,2% (2,4 milhões).
