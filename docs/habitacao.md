# Imóveis e construção

Em **Crescimento e atividade → Imóveis e construção**, selecione o tema, o período e a medida do gráfico. O histórico e o CSV respeitam o recorte, com um campo por medida e a unidade no cabeçalho do CSV para Excel. Cada cartão informa o mês de seu último valor disponível.

## O que cada série mede

| Fonte mensal | Cobertura e unidade | Interpretação |
| --- | --- | --- |
| [Fipe · Índice FipeZAP](https://www.fipe.org.br/pt-br/indices/fipezap/) | Conjunto das cidades e cidades acompanhadas. Preço em R$/m², variação mensal e em 12 meses em %. | Anúncios de apartamentos prontos e de salas ou conjuntos comerciais de até 200 m². Venda e aluguel mensal são separados. Os valores de fechamento podem diferir. |
| [IBGE · SINAPI 2296](https://sidra.ibge.gov.br/tabela/2296) | Brasil e 27 UFs. Custo médio por m² (48), materiais (2119), mão de obra (2120), variação percentual mensal (1196) e em 12 meses (1198). | Preços correntes da construção. A série sem desoneração possui [tabela própria](https://sidra.ibge.gov.br/tabela/6586). |
| [FGV IBRE · INCC](https://portalibre.fgv.br/estudos-e-pesquisas/indices-de-precos/incc) | Sete capitais, INCC-M em % via SGS 7456. | Os acumulados do catálogo usam composição mensal. O SINAPI e o INCC têm cestas e calendários próprios. |
| BCB · [saldo 20612](https://dadosabertos.bcb.gov.br/dataset/20612-saldo-da-carteira-de-credito-com-recursos-direcionados---pessoas-fisicas---financiamento-imob), [concessões 20704](https://dadosabertos.bcb.gov.br/dataset/20704-concessoes-de-credito-com-recursos-direcionados---pessoas-fisicas---financiamento-imobiliario) e [juros 20774](https://dadosabertos.bcb.gov.br/dataset/20774-taxa-media-de-juros-das-operacoes-de-credito-com-recursos-direcionados---pessoas-fisicas---fi) | Brasil, pessoas físicas, recursos direcionados. Valores em R$ milhões, taxa em % a.a. | O saldo é o estoque ao fim do mês. As concessões são as novas operações no mês. A taxa média dos novos contratos é ponderada pelo valor concedido. |

A extensão começa em janeiro de 2022 ou no início da cobertura da cidade, se posterior. As séries são mensais sem ajuste sazonal adicional. Saldo e INCC-M vêm do catálogo mensal do Observatório. O histórico do INCC-M preserva toda a cobertura desse catálogo. A coluna de saldo é vinculada pelo mês de referência, com campos vazios durante diferenças de atualização. Nem as datas de referência nem as de coleta representam, necessariamente, a data de divulgação pelo produtor.

A [planilha oficial FipeZAP](https://downloads.fipe.org.br/indices/fipezap/fipezap-serieshistoricas.xlsx) usa médias móveis trimestrais. O painel resume apenas os totais por cidade e segmento. As variações publicadas do índice são convertidas de fração para percentual e arredondadas a duas casas. Uma variação anual ausente permanece em branco. A cobertura pode mudar. Na coleta de dezembro de 2026 eram 56 cidades na venda residencial, 36 na locação residencial e 10 em cada segmento comercial. A composição do agregado é a da Fipe.

## Limites de acesso

O [Secovi-SP](https://secovi.com.br/pesquisa-mensal-do-mercado-imobiliario/) divulga a pesquisa de novos imóveis residenciais na cidade de São Paulo. Para consultar vendas, lançamentos e oferta, use o link nos detalhes do FipeZAP. A automatização depende de um histórico reutilizável em formato estável, com a mesma região e definição ao longo do tempo. O painel evita inferir transações a partir de anúncios.

A FGV distingue os períodos de coleta do INCC-M (dia 21 anterior a 20), INCC-DI (mês civil) e INCC-10 (dia 11 anterior a 10). Apenas o INCC-M já identificado no catálogo está em gráfico. Consulta pública dos resultados gerais e assinatura de históricos detalhados têm condições próprias. Ver [fontes e termos](dados-publicos.md). A atribuição aos produtores deve acompanhar qualquer uso dos números. A disponibilização de resumos no painel não transfere direitos sobre planilhas, informes ou bases completas.

## Operação

Se a [API de agregados do IBGE](https://servicodados.ibge.gov.br/api/docs/agregados?versao=3) estiver indisponível, o coletor consulta a mesma tabela 2296 pela [API SIDRA](https://apisidra.ibge.gov.br/). As duas rotas usam as mesmas cinco variáveis, Brasil e as 27 UFs, com a mesma janela mensal. A validação do calendário e dos custos é comum. Uma resposta com valores inconsistentes interrompe a atualização. Quando há mudança nas séries, a publicação registra a URL usada e o SHA-256 da resposta dessa rota.

Execute `python scripts/update_housing.py --raw-dir work/housing` para guardar também os originais fora do controle de versão. O parâmetro é opcional. O JSON compacto em `data/extensions/housing.json` guarda URLs, SHA-256 dos arquivos de origem e o instante da coleta que alterou as séries. Coletas sem mudança mantêm o arquivo anterior byte a byte.

A coleta tem limites de tamanho e tempo e até duas novas tentativas em falhas transitórias. A validação verifica abas, cabeçalhos, referências e preços da aba Resumo, unidades do SIDRA, composição de custos até um centavo, cobertura de todas as UFs, calendário contínuo e meses comuns das séries de financiamento. A saída de até três cidades do FipeZAP por coleta é aceita e fica no registro da execução. A falta de São Paulo, do conjunto das cidades, de uma UF ou de meses já publicados, assim como qualquer outra falha, interrompe a atualização antes da substituição atômica. Verifique a fonte indicada antes de adaptar uma coluna ou regra. Use `python -m pytest tests/test_housing.py` e os testes de navegador em `web/tests/housing.spec.mjs` para conferir a próxima versão.
