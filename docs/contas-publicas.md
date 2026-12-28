# Contas públicas

O painel reúne duas apurações fiscais. **No Tesouro, resultado primário positivo indica superávit. No BCB, necessidade de financiamento positiva indica déficit.** As unidades, a abrangência e os métodos também diferem.

## Governo Central em reais correntes

Na [visão do Governo Central](https://lukasmonken.github.io/observatorio-credito-brasil/#fiscal?v=1&fiscal-view=tesouro), a fonte é a tabela 1.1 do [Resultado do Tesouro Nacional (RTN)](https://www.tesourotransparente.gov.br/ckan/dataset/resultado-do-tesouro-nacional). Desde janeiro de 1997, a tabela registra mensalmente os fluxos de caixa do Tesouro Nacional, da Previdência Social e do Banco Central. O resultado primário é apurado acima da linha, sem juros.

1. Da receita total, subtraia as transferências por repartição de receita para obter a receita líquida.
2. Da receita líquida, subtraia a despesa total. O saldo positivo indica superávit primário e o negativo, déficit.

Em outubro de 2026, por exemplo, R$ 253,15 bilhões de receita líquida menos R$ 200,88 bilhões de despesa total resultaram em superávit de R$ 52,27 bilhões. O painel arredonda apenas para exibição. [Boletim de outubro de 2026](https://www.tesourotransparente.gov.br/publicacoes/boletim-resultado-do-tesouro-nacional-rtn/2026/10)

As tabelas de composição preservam os sinais de cada parcela. A rubrica 4.4 reúne as despesas do Executivo sujeitas à programação financeira, incluindo as obrigatórias com controle de fluxo e as discricionárias.

### Períodos e exportação

O resumo compara a referência selecionada com o mesmo período do ano anterior. O acumulado no ano começa em janeiro. A janela de 12 meses termina no mês indicado e compartilha 11 meses com a janela seguinte. Os cálculos usam o histórico completo antes do filtro do gráfico. Uma janela incompleta fica sem valor. Assim, o primeiro acumulado de 12 meses termina em dezembro de 1997.

O painel mostra bilhões de reais correntes. O CSV mantém os **milhões de reais correntes** da planilha, sem ajuste pela inflação, e inclui as 13 rubricas, os limites de cada janela, a fonte, as datas de atualização e coleta e o SHA-256 da planilha.

### Coleta do Tesouro

O [fluxo do GitHub Actions](../.github/workflows/update-treasury.yml) consulta a planilha de segunda a sexta às 17h37 de Brasília. O coletor verifica unidade, rubricas, sequência mensal e quatro identidades contábeis por mês, com tolerância de R$ 1. Confere os componentes da receita e da despesa, a receita líquida e o resultado primário. Aceita revisões históricas e rejeita perda de cobertura ou versão anterior à armazenada. Alterações em `data/treasury/central.json` passam pelos testes antes da publicação, separadamente da coleta do BCB.

Para atualizar a base local do Tesouro, execute na raiz do repositório com Python 3.14.

```bash
python -m pip install --only-binary=:all: --require-hashes -r requirements-treasury.txt
python scripts/update_treasury.py
```

## Contas em detalhe

A visão [Contas em detalhe](https://lukasmonken.github.io/observatorio-credito-brasil/#fiscal?v=1&fiscal-view=contas) abre as contas do Governo Central em até seis níveis. Usa as tabelas 1.2 e 1.2-A da mesma planilha do RTN, mensais desde janeiro de 1997, guardadas em `data/extensions/public_accounts.json`.

- **Valores.** A base guarda os valores correntes, em R$ milhões, e um fator mensal de correção. O fator vem da divisão entre a tabela corrigida pelo IPCA (1.2-A) e a nominal (1.2). O coletor confere esse fator em todas as contas.
- **Períodos.** A tela soma o mês, o ano até o mês ou 12 meses. Uma soma incompleta fica sem valor. A variação de um ano só aparece quando a fonte já abria a conta em todos os meses comparados.
- **Partes.** As partes somam a conta de origem. A coleta exige isso nos últimos 60 meses, com tolerância de R$ 20 mil. Nos anos antigos, a diferença aparece como "Sem detalhamento na fonte".
- **Valor já incluído.** Quando a fonte lista uma única parte, trata-se de um "dos quais", como os precatórios. Ela aparece à parte e não é uma divisão.
- **Juros.** Os ajustes, os juros nominais e o resultado nominal saem um mês depois. A tela usa o último mês publicado e informa a data.
- **Nomes.** A tela usa nomes simples. O nome e o código da fonte ficam nos detalhes técnicos e no CSV. Uma conta nova aparece com o nome da fonte, sem exigir alteração no site.

A coleta usa o mesmo download da tabela resumida e compara as 13 contas comuns às duas. Se só o detalhamento falhar, a tabela resumida segue publicada, a última versão válida do detalhamento permanece no ar e a rotina termina com erro para gerar o aviso.

## Banco Central em percentual do PIB

Cinco séries mensais oficiais do Banco Central, com metadados conferidos em 26/11/2026.

| SGS | Indicador | Referência | Abrangência |
| --- | --- | --- | --- |
| 13762 | [Dívida bruta — DBGG](https://dadosabertos.bcb.gov.br/dataset/13762-divida-bruta-do-governo-geral--pib---metodologia-utilizada-a-partir-de-2008) | Estoque na referência | Governo geral |
| 4513 | [Dívida líquida — DLSP](https://dadosabertos.bcb.gov.br/dataset/4513-divida-liquida-do-setor-publico--pib---total---setor-publico-consolidado) | Estoque na referência | Setor público consolidado |
| 5793 | [Resultado primário — 12 meses](https://dadosabertos.bcb.gov.br/dataset/5793-nfsp-sem-desvalorizacao-cambial--pib---fluxo-acumulado-em-12-meses---resultado-primario---tota) | Fluxo acumulado em 12 meses | Setor público consolidado |
| 5727 | [Resultado nominal — 12 meses](https://dadosabertos.bcb.gov.br/dataset/5727-nfsp-sem-desvalorizacao-cambial--pib---fluxo-acumulado-em-12-meses---resultado-nominal---total) | Fluxo acumulado em 12 meses | Setor público consolidado |
| 5760 | [Juros nominais — 12 meses](https://dadosabertos.bcb.gov.br/dataset/5760-nfsp-sem-desvalorizacao-cambial--pib---fluxo-acumulado-em-12-meses---juros-nominais---total---) | Fluxo acumulado em 12 meses | Setor público consolidado |

### Leitura e transformações

Preservamos os valores oficiais e o sinal da necessidade de financiamento: nos resultados primário e nominal, positivo significa déficit, negativo significa superávit. Não inverter sinais nas exportações. Ver [Manual de Estatísticas Fiscais do BCB, cálculo dos fluxos](https://www.bcb.gov.br/content/estatisticas/Documents/notas_metodologicas/estatisticas-fiscais/estatisticasfiscais.pdf).

Dívidas são estoques; resultados e juros já são fluxos acumulados em 12 meses. As observações mensais destes últimos compartilham meses e não podem ser somadas novamente. O resultado primário usa caixa, os juros usam competência. Nominal inclui primário e juros.

DBGG e DLSP possuem abrangências diferentes; não interpretar a subtração como ativos públicos. Juros em % do PIB não são taxa de juros em % a.a. As relações com o PIB são fornecidas pelo BCB, sem recalcular denominadores no painel.

No catálogo, measure_type=rate representa a relação percentual publicada, não o caráter econômico do numerador. fiscal_basis distingue stock e flow12. Transformações autorizadas: original, diferença em p.p. ante o mês anterior e ante 12 meses. Sem soma, percentual de variação, deflação ou base 100.

O resumo usa a referência escolhida, sem recuar silenciosamente para valores antigos. Ausências aparecem como travessão e ficam vazias na exportação. A seção Contas públicas oferece filtros, histórico, links compartilháveis e CSV com unidade, abrangência, fonte e identificação da coleta. O coletor consulta todo o histórico para incorporar revisões.
