# Paridade de cálculos e manutenção do site

O [GitHub Pages](https://lukasmonken.github.io/observatorio-credito-brasil/) é a única interface do projeto. Parte dos cálculos roda no navegador. Os testes refazem esses cálculos em Python e comparam os resultados. O painel local em Streamlit foi aposentado em dezembro de 2026. O código dele continua no histórico do Git e nas cópias de backup anteriores.

## Cobertura verificada

| Área | No site | Verificação |
| --- | --- | --- |
| Séries mensais, crédito, inflação, trabalho, atividade e setor externo | Catálogo e arquivos preparados por Python | [Testes do modelo](../web/tests/model.test.mjs) e [navegação web](../web/tests/navigation.spec.mjs). |
| Correlações e defasagens | Associação das séries por mês no navegador | Mesmos pares em Python para dois pares de indicadores e defasagens de 0, 6, 12 e 24 meses. Erro absoluto na correlação inferior a 10⁻¹². |
| Comparação em base 100 | Rebase no navegador | Mesmo mês-base, série e referência em Python, erro absoluto inferior a 10⁻¹⁰ ponto do índice. Lacunas e bases inválidas têm testes próprios. |
| Revisões | Comparação no navegador | Igualdade com os registros comparados em Python, após ordenação, para as versões selecionadas. |
| Meta Selic na Visão geral | Última pesquisa Focus, quando posterior ao mês da série 432 | Valor e data recalculados em Python a partir do arquivo do Focus e comparados com o cartão. |
| [Focus](juro-real-focus.md) | Cálculo em Python, visualização e CSV no navegador | Todas as pesquisas com cálculo decimal independente, [testes do modelo](../web/tests/model.test.mjs) e [testes de navegador](../web/tests/focus.spec.mjs). |
| Tesouro, instituições, imóveis, comércio por produto e detalhamento de modalidades | Telas e arquivos do site | [Testes específicos do navegador](../web/tests/), com conferência das fontes, unidades ou downloads conforme o módulo. |

## Referência independente do Focus

[O gerador de referências](../web/tests/parity.py) lê diretamente as medianas e as agendas de [expectations.json](../data/focus/expectations.json). Para cada pesquisa, refaz a janela dos 12 meses completos seguintes e as datas de decisão, inclusive as estimadas. Compartilha com a produção a definição de [dia útil financeiro](../observatorio/credit_calendar.py). A validade dos feriados depende dos testes do calendário.

A referência usa 40 algarismos de precisão decimal e agrupa os dias úteis por taxa vigente. Uma decisão passa a contar no primeiro dia útil posterior. Para cada taxa anual `r` aplicada por `d` dias, o fator é `(1 + r/100)^(d/252)`. O produto desses fatores fornece o fator nominal. O produto dos 12 fatores mensais fornece o fator de inflação. A divisão do primeiro pelo segundo fornece o fator real. Cada fator é convertido em percentual ao subtrair 1 e multiplicar por 100. A [produção](../observatorio/focus.py) preserva sua composição por logaritmos.

O teste aceita erro absoluto de até **10⁻¹³ ponto percentual** exclusivamente nas três taxas. A [auditoria de 18/12/2026](auditoria-2026-12-18.md) detectou diferenças de até 3 × 10⁻¹⁵ p.p. entre ambientes. A comparação local das 204 pesquisas até dezembro de 2026 com a referência decimal apontou até 5,33 × 10⁻¹⁵ p.p. para os juros nominal e real, e 1,78 × 10⁻¹⁵ p.p. para o IPCA. O limite oferece margem para aritmética de ponto flutuante. Mesmo dentro dele, uma diferença no valor exibido com duas casas reprova o teste.

Datas, medianas, agenda, estimativas e dias úteis exigem igualdade exata. O CSV mantém a precisão da série publicada. SHA-256 é conferido integralmente contra cada manifesto, inclusive na [geração do site](../web/build.mjs). Uma tolerância matemática jamais autoriza aceitar um arquivo com hash divergente.

## Como verificar e manter

Com as dependências do [ambiente web](github-pages.md#executar-localmente) instaladas, execute os comandos na raiz do projeto.

```bash
python -m pytest tests/test_focus.py tests/test_focus_client.py
python scripts/build_pages_data.py
python web/tests/parity.py
cd web
npm test
npm run build
npm run test:browser
```

A geração do pacote precede os testes. Use as mesmas entradas e o mesmo commit para comparar os resultados locais aos do GitHub. O teste de paridade roda nas rotinas de [Pages](../.github/workflows/pages.yml) e [backup](../.github/workflows/backup-data.yml).

1. Ao mudar uma fórmula compartilhada, atualize a documentação e os casos independentes de teste. Confira unidade, mês de referência, lacunas, filtros e CSV antes de publicar.
2. Uma falha pede investigação da entrada, calendário ou fórmula antes de alterar tolerâncias.
