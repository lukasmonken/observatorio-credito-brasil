# Próximas implementações

Este documento distingue funcionalidades planejadas de funcionalidades já disponíveis.

| Item | Entrega | Estado |
| --- | --- | --- |
| 1 | Inflação detalhada: IPCA, IPCA-15, INPC, IGP-M, INCC-M e nove grupos nacionais do IPCA | Ampliado: IPCA, INPC e IPCA-15 com 24 referências, hierarquia nacional até subitens e índice/grupos por localidade pesquisada; INCC-DI/INCC-10, subitens regionais e histórico anterior permanecem futuros |
| 2 | Composição do crédito: PF/PJ, modalidades e outras aberturas do BCB | Primeira entrega: sete modalidades PF/PJ, saldos e participações; outras aberturas permanecem planejadas |
| 3 | Comparação em base 100 | Disponível |
| 4 | Compartilhamento dos filtros por URL | Disponível |
| 5 | Boletim automático da coleta, com novas referências, variações e revisões separadas | Implementado |
| 6 | Instituições financeiras: capital, Basileia e comparação entre instituições | Planejado; adicionado em 05/11/2026 |
| 7 | Evolução para Observatório Econômico do Brasil, com navegação por módulos e resumo de indicadores | Visão geral unificada no site em 17/12/2026 |
| 8 | Crescimento e atividade: PIB, IBC-Br, indústria, comércio e serviços | Implementado: PIB trimestral, oito componentes, IBC-Br com e sem ajuste sazonal e três pesquisas mensais; filtros, comparação anual e exportações |
| 9 | Setor externo: balança comercial, câmbio, reservas e contas externas | Implementado: seis séries mensais BCB, filtros, acumulados e exportação. Detalhamento Comex Stat por parceiros/produtos permanece planejado. |
| 10 | Mercado imobiliário e construção: FipeZap, Secovi-SP, INCC, SINAPI e crédito imobiliário | Planejado; acesso às fontes condicionado conforme catálogo |
| 11 | Trabalho e renda: PNAD Contínua nacional | Primeira entrega implementada: desocupação, ocupados, desocupados e rendimento real habitual; contas públicas e recortes regionais permanecem futuros |
| 12 | Exportações prontas para análise: CSV compatível com planilhas e melhoria do Excel existente | Implementado: perfis Excel em português e análise, proteção de textos e planilha formatada com procedência |
| 13 | Personalização e exportação de gráficos com título, números, unidades e fonte | Implementado: prévia, PNG/SVG, título/subtítulo, cores, tema, dimensões, resolução e rótulos |

Os itens futuros são um backlog de possibilidades. O usuário esclareceu em 05/11/2026 que não deseja implementar todas essas expansões agora. O item 5 foi concluído separadamente, conforme combinado.

## 12. Exportações prontas para análise

Implementado em 09/11/2026. Todos os downloads CSV do painel usam o perfil selecionado em **Opções de exportação**. O padrão é Excel em português (`;`, decimal `,`, cabeçalhos em português); análise preserva vírgula, ponto decimal e campos originais. Ambos usam UTF-8 com BOM, datas ISO, precisão sem arredondamento e proteção de textos contra fórmulas. Importar identificadores como texto preserva zeros à esquerda; o formato XLSX já define códigos como texto. O Excel do Explorador inclui fonte e coleta em cada linha, cabeçalhos alinhados, números e datas tipados, larguras, quebra de texto, filtros e congelamento de cabeçalho e identificação.

Requisitos de origem:

Relato do usuário: o CSV foi baixado e os dados aparentavam estar corretos, mas a apresentação ficou desconfigurada ao abrir. A causa ainda não foi reproduzida nem diagnosticada; investigar separador, codificação, convenções numéricas e programa de abertura antes de alterar o exportador.

- Oferecer um formato CSV adequado ao Excel em português, com separador e decimal coerentes, acentos preservados e cabeçalhos claros; considerar um perfil interoperável separado para ferramentas analíticas.
- Manter uma linha por observação, datas consistentes, colunas estáveis, valores numéricos sem símbolos misturados, unidade e fonte identificadas. Preservar zeros e códigos de identificação e distinguir dados ausentes.
- Aprimorar a exportação Excel já existente para abertura imediata: tipos de célula, formatos de data/número, filtros, cabeçalho fixo, largura de colunas e uma aba de metadados.
- Explicar na escolha de formato que CSV não armazena cores, larguras ou formatação de células; essas propriedades pertencem ao arquivo Excel.
- Validar acentos, aspas, separadores, datas, decimais e proteção contra fórmulas; testar importação e reimportação sem perda ou mudança de valores.

## 13. Gráficos personalizáveis para download

Implementado em 09/11/2026. Abra **Personalizar e baixar gráfico**, ajuste a composição e gere a prévia. No site, o link baixa exatamente a imagem da prévia (PNG ou SVG); alterar um controle invalida o download até gerar uma nova prévia. Na versão Streamlit, ative **Personalizar imagem** e use a câmera da prévia, com o formato escolhido. Fonte, coleta, período, unidades e eixos integram a composição. Linhas, barras e pontos estão disponíveis nas séries temporais; dispersão mantém seu tipo. Rótulos podem ser ocultos, no último valor ou em todos os pontos até o limite de 60. A exportação usa todas as séries e o intervalo escolhidos nos filtros, preservando lacunas e sem aplicar ocultações/zoom temporários do gráfico principal.

Requisitos de origem:

Relato do usuário: o gráfico exportado saiu sem título e sem os números esperados. Reproduzir a exportação e distinguir números dos eixos de rótulos nos pontos antes da implementação.

- Criar uma prévia de exportação com título/subtítulo editáveis, período, unidade, legenda, fonte e data-base.
- Permitir escolher tipo de gráfico entre opções compatíveis com a análise, cores das séries, tema/fundo, dimensões, resolução e tamanho da fonte.
- Oferecer rótulos de valores nos pontos, somente no último ponto ou desativados; manter escalas e números dos eixos legíveis, com limites para evitar sobreposição.
- Exportar a composição completa em imagem; avaliar PNG e SVG conforme suporte do renderizador e validar equivalência entre prévia e arquivo.
- Avaliar primeiro os recursos da biblioteca de gráficos já utilizada, sem pressupor uma integração externa ou serviço pago.
- Respeitar as unidades e os dados: personalização visual não pode alterar valores, ocultar transformações ou produzir comparação enganosa.

Critérios de aceite: título, eixos, legenda, unidades e fonte presentes no arquivo final; cores e rótulos refletem a prévia; funcionamento nos temas claro/escuro e em dispositivos móveis. Os itens 12 e 13 estão implementados.

## Direção do produto: Observatório Econômico do Brasil

Solicitação registrada em 05/11/2026. Ampliar o escopo do Observatório para a economia brasileira, preservando o crédito como módulo próprio. O Panorama Brasil chegou ao site e ao Streamlit em 10/11/2026. Em 17/12/2026, o site reuniu o resumo da economia e os indicadores das famílias na Visão geral.

Menu proposto:

1. **Visão geral** reúne os principais indicadores da economia e das finanças das famílias, com o período de referência de cada medida.
2. **Crédito**: manter as análises atuais e ampliar modalidades e composição.
3. **Instituições financeiras**: módulo IFData descrito abaixo, com capital e Basileia.
4. **Inflação**: IPCA, IPCA-15, INPC, IGP-M e INCC, com seletor da variante e metodologia.
5. **Crescimento e atividade**: PIB trimestral e seus componentes; IBC-Br, produção industrial, comércio e serviços mensais.
6. **Setor externo e câmbio**: exportações, importações e saldo comercial, parceiros e produtos; PTAX, reservas e balanço de pagamentos em subseções próprias.
7. **Imobiliário e construção**: preços de venda/locação, vendas e lançamentos de imóveis novos, custos de construção e financiamento imobiliário.
8. **Trabalho e renda / Contas públicas / Regiões**: expansões posteriores, sem páginas vazias antes de haver dados validados.

Manter o menu selecionável, responsividade, tipografia de sistema e temas claro/escuro. Usar abas ou subseções dentro de cada módulo para evitar uma navegação com dezenas de itens.

### Sequência proposta, ainda sem cronograma

- Preparar catálogo de múltiplas fontes, com identificadores próprios: nem toda série será identificada por código SGS.
- A Visão geral, a expansão da inflação e os indicadores de atividade já usam APIs públicas documentadas.
- Acrescentar Comex Stat e PTAX; executar o módulo IFData como entrega própria.
- Integrar FipeZap por planilha oficial e SINAPI; INCC/FGV e Secovi avançam conforme disponibilidade e condições de reutilização.
- Ampliar trabalho/renda, fiscal e regiões após estabilizar os módulos anteriores.

O [catálogo de fontes e viabilidade](fontes-expansao.md) registra exemplos, formas de acesso e restrições. A ordem é uma proposta para implementação futura, não uma promessa de cobertura integral de cada fonte.

## 6. Instituições financeiras e capital

Objetivo: consultar uma instituição ou conglomerado, acompanhar seus indicadores ao longo do tempo e comparar entidades com o mesmo perímetro e data-base.

### Primeira entrega proposta

- Menu com busca por nome e identificação da entidade, trimestre e tipo de consolidação.
- Índice de Basileia e, conforme cobertura validada, índices de Capital Principal e Nível I, Patrimônio de Referência e ativos ponderados pelo risco (RWA).
- Histórico trimestral, comparação entre entidades e exportação CSV com fonte, unidade e data-base.
- Ativo total, patrimônio líquido, carteira de crédito e resultado, após validação do significado e periodicidade de cada campo.
- Manter os modos claro/escuro e a tipografia do painel.

### Expansões posteriores

- Composição da carteira por PF/PJ, modalidade, atividade econômica e região, conforme relatórios disponíveis.
- Indicadores de qualidade da carteira e rentabilidade, apenas após validar cobertura e fórmulas; distinguir dados publicados de cálculos do Observatório.
- Filtros por segmento e tipo de instituição quando disponíveis no cadastro.

### Fonte e critérios de implementação

Usar o [IFData do Banco Central](https://dadosabertos.bcb.gov.br/dataset/ifdata---dados-selecionados-de-instituies-financeiras), pela [API OData](https://olinda.bcb.gov.br/olinda/servico/IFDATA/versao/v1/odata/), com coletor separado do SGS. Validar o catálogo de relatórios, campos, unidades, paginação e disponibilidade histórica antes de fixar códigos no coletor.

A divulgação é trimestral: o BCB informa prazo de 60 dias após março, junho e setembro e 90 dias após dezembro. Mostrar data-base, data de coleta e eventual defasagem separadamente.

A [metodologia oficial](https://www.bcb.gov.br/conteudo/dadosabertos/BCBDesig/IFData%20-%20Esclarecimentos%20e%20Metodologia.pdf) distingue instituições individuais, conglomerados financeiros e conglomerados prudenciais. As informações de capital usam conglomerados prudenciais e instituições independentes a partir de março de 2015. Não atribuir automaticamente um indicador consolidado a cada CNPJ do grupo, somar entidades com seus conglomerados ou unir perímetros históricos incompatíveis.

Preservar valores ausentes como indisponíveis, nunca como zero. Não presumir cobertura de todas as instituições ou de todos os indicadores em todos os trimestres. Tratar mudanças cadastrais e revisões sem perder a identificação histórica.

Validar os requisitos regulatórios por entidade e período antes de oferecer qualquer comparação com mínimos exigidos. Basileia isoladamente não será convertida em selo de segurança ou ranking de solvência.

Critérios de aceite: reconciliar amostras com o IFData oficial; validar unidades, zeros, ausências e duplicidades; testar atualização e revisões; mostrar fonte e perímetro em cada visualização. Este módulo ainda não está implementado.

## Visão geral do site — implementada

A página inicial reúne nove cartões. Os seis indicadores da economia são a variação trimestral do PIB com ajuste sazonal, o IPCA em 12 meses, a meta Selic no fim do mês concluído, a desocupação no trimestre móvel, o dólar médio mensal e o saldo mensal de bens do balanço de pagamentos. Os outros três mostram inadimplência das pessoas físicas, endividamento das famílias e comprometimento da renda.

Cada cartão tem sua própria referência. Se faltar o cálculo da última observação, o cartão informa a ausência. A seção **Detalhes técnicos** reúne fontes, códigos e explicações. A página mantém o histórico selecionável, a exportação de imagem, o resumo CSV e os atalhos aos módulos. Links antigos para `#panorama` abrem a Visão geral com a seleção preservada.

## Revisão de qualidade — ciclo encerrado em 03/12/2026

As sete correções identificadas foram entregues em PRs anteriores e verificadas em conjunto. Fases 4 a 7 reconciliadas e documentadas em [encerramento da revisão](encerramento-qualidade.md). O plano abaixo é preservado como histórico; expansões e riscos residuais mantêm tarefas próprias.

O trabalho começa pela investigação de possíveis erros silenciosos nas séries. As seis hipóteses do levantamento precisam de evidência no código e nos dados. Preservar números, filtros, arquivos exportados, URLs e apresentação de ambas as interfaces. Usar branch dedicada e commits pequenos. Mudanças visíveis, dependências, renomeações e cada fase ou lote dependem de aprovação. Registrar código aparentemente obsoleto para decisão posterior.

1. **Mapear o projeto e verificar as seis hipóteses.** Inventariar arquivos, funcionalidades, dependências e versões. Diagramar o fluxo da fonte à tela e mapear acoplamentos entre Pages e Streamlit. Verificar conteúdo sem JS, prévias sociais, rotas #panorama e #overview, falhas de carregamento e última atualização, impacto do nome histórico do repositório e integridade das séries. Registrar evidências e perguntas.
2. **Registrar a referência de testes e dados.** Reaproveitar os testes atuais. Caracterizar transformações, valores de referência e contratos JSON/CSV. Conferir tipos, escala, unidade, frequência, código SGS, datas, lacunas, duplicatas e séries vazias. Registrar resultados em ambas as interfaces, inclusive filtros, downloads, console, mobile, links diretos, rede indisponível e JavaScript desativado.
3. **Priorizar achados da revisão técnica.** Produzir tabela com arquivo e linha, evidência, severidade, esforço e risco. Cobrir dados e metodologia, erros silenciosos, carregamento, segurança, dependências, acessibilidade, SEO, desempenho, qualidade do código, documentação e CI. Relacionar achados às tarefas já abertas.
4. **Planejar lotes de correção para aprovação.** Para os achados escolhidos, formar lotes de até três mudanças relacionadas. Listar arquivos atingidos, testes, riscos e como desfazer cada lote. Aguardar aprovação.
5. **Executar os lotes aprovados e comparar resultados.** Usar branch dedicada e commits atômicos. Aplicar apenas o escopo autorizado. Comparar com a referência, registrar diff, testes e lacunas de verificação. Pausar em falha e entre lotes. Considerar testes e CI, erro e atualização, roteamento, SEO e conteúdo estático, organização, acessibilidade, desempenho e documentação.
6. **Revisar o conjunto das mudanças nas duas interfaces.** Comparar o diff completo com a referência. Procurar regressões em números, URLs, downloads e Streamlit. Repetir casos de borda com série vazia, API indisponível, mobile e JS desativado. Submeter correções adicionais à aprovação.
7. **Documentar resultados e manutenção.** Atualizar o README com instruções de coleta e testes. Registrar por commit as evidências de preservação do comportamento, pendências, motivos e riscos residuais.

Aproveitar as tarefas existentes de fontes e unidades, auditoria, paridade e prévias sociais. [Acompanhar as sete fases no Todoist](https://app.todoist.com/app/task/6j33xhgvfHW3FpX6).

### Achados da revisão de 17/11/2026

Revisão do código que entrou na [PR 71](https://github.com/lukasmonken/observatorio-credito-brasil/pull/71), incluindo as duas interfaces, SQL, coleta, publicação, monitoramento e testes. Os cenários de falha abaixo são reproduções controladas ou constatações no código. A ocorrência em uma coleta real precisa de verificação própria.

- **Implementado — Alinhar os indicadores SQL às transformações do catálogo.** Com valores de teste 1, 2 e 3, a consulta v_monthly_changes devolveu variação mensal nula para o câmbio SGS 3698 e média móvel 2 para o IPCA SGS 433. O catálogo autoriza a variação do câmbio e não oferece essa média para o IPCA. Comparar cada campo da consulta com as transformações autorizadas e com o cálculo Python, inclusive lacunas e denominadores zero. [Código](https://github.com/lukasmonken/observatorio-credito-brasil/blob/328102351d6a7860d1131a9dc48343f96b2d9de0/sql/views.sql#L26) · [Todoist](https://app.todoist.com/app/task/6j342QFQ4VwvcHw6)
- **Implementado — Manter os metadados relacionais sincronizados com o catálogo.** Ao recadastrar uma série em SQLite com outro segmento, o JSON recebeu o novo segmento e a coluna usada pelas consultas manteve Brasil. A atualização também omite classificação e tipo de medida. Recadastrar com metadados alterados e conferir coerência nas colunas, no JSON e nas consultas, preservando a proteção de unidade e frequência. [Código](https://github.com/lukasmonken/observatorio-credito-brasil/blob/328102351d6a7860d1131a9dc48343f96b2d9de0/observatorio/db.py#L96) · [Todoist](https://app.todoist.com/app/task/6j342QG78gVVpxh6)
- **Implementado — Monitorar os arquivos publicados de inflação e Parquet.** Em simulação, site.json declarou um arquivo de inflação e um Parquet ausentes. O monitor HTTP retornou ok. Na época, o teste de navegador em produção percorria Panorama, Visão geral e Juros e crédito. Simular arquivo ausente e corrompido em cada formato. O monitor no GitHub deve identificar qual arquivo falhou. [Código](https://github.com/lukasmonken/observatorio-credito-brasil/blob/328102351d6a7860d1131a9dc48343f96b2d9de0/scripts/monitor_pages.py#L87) · [Todoist](https://app.todoist.com/app/task/6j342QMcXWHCpwrc)
- **Implementado — Preservar a seção ao usar o atalho de teclado para os dados.** O atalho usa #content. A função de roteamento interpretou esse fragmento como overview. Ao acionar o atalho em outra seção, o evento de navegação troca a análise. Em Trabalho e renda e Inflação, mover o foco ao conteúdo principal mantendo a página, o histórico e os filtros. [Código](https://github.com/lukasmonken/observatorio-credito-brasil/blob/328102351d6a7860d1131a9dc48343f96b2d9de0/web/index.html#L18) · [Todoist](https://app.todoist.com/app/task/6j342QPm7HR4JHXc)
- **Implementado — Incluir o trimestre e o território no link da análise regional.** Ao serializar a visão regional, UFs e trimestre 202602, o resultado foi apenas #labor. Quem abre o link recebe a visão nacional padrão. Compartilhar e reabrir cada combinação de visão, nível territorial e trimestre, mantendo compatibilidade com links antigos. [Código](https://github.com/lukasmonken/observatorio-credito-brasil/blob/328102351d6a7860d1131a9dc48343f96b2d9de0/web/src/share.js#L8) · [Todoist](https://app.todoist.com/app/task/6j342QJCQ2WXC6P6)
- **Implementado — Identificar corretamente a frequência no arquivo de cobertura.** A consulta conta observações trimestrais sob os nomes observed_months e missing_months. Esses nomes são exportados para coverage.csv. Um registro de PIB representa um trimestre. Validar uma série mensal e outra trimestral, incluindo uma lacuna. Explicitar a unidade da contagem e prever compatibilidade com os consumidores do CSV. [Código](https://github.com/lukasmonken/observatorio-credito-brasil/blob/328102351d6a7860d1131a9dc48343f96b2d9de0/sql/views.sql#L13) · [Todoist](https://app.todoist.com/app/task/6j342QMcc59pXgp6)
- **Implementado — Evitar novo download da base quando só muda o horário de geração.** O horário de geração entra no conteúdo que determina o nome e o hash do JSON. Duas publicações dos mesmos dados em horários distintos recebem hashes diferentes e o navegador baixa a base novamente. Gerar duas vezes com os mesmos insumos e verificar que o identificador dos dados é estável. Uma alteração real dos dados deve continuar sendo detectada. [Código](https://github.com/lukasmonken/observatorio-credito-brasil/blob/328102351d6a7860d1131a9dc48343f96b2d9de0/scripts/build_pages_data.py#L78) · [Todoist](https://app.todoist.com/app/task/6j342QRr2VvcPhgc)

Na data da revisão, o carregamento inicial já tinha mensagem de falha e opção de tentar novamente. Panorama e Visão geral tinham rotas próprias. O resumo sem JavaScript e a prévia pública dos links foram implementados depois. A revisão não reconciliou todas as observações históricas com as fontes externas.


## Contas públicas — primeira entrega BCB (26/11/2026)

Implementação dos indicadores DBGG (13762), DLSP (4513), primário (5793), nominal (5727) e juros nominais (5760), todos em % do PIB. Página própria com referência comum, histórico, diferenças em p.p., exportação identificada e fontes.

## Contas públicas — Governo Central (14/12/2026)

Implementada a coleta independente de receitas, despesas e resultado primário do Governo Central pelo Tesouro Nacional. A primeira base cobre 358 meses de janeiro de 1997 a outubro de 2026. O painel permite acompanhar 13 rubricas, comparar períodos, alternar entre mês, acumulado no ano e 12 meses e baixar o CSV. [Definições e critérios](contas-publicas.md)

## Concessões de crédito — implementado (15/12/2026)

Em **Juros e crédito**, o painel compara o volume mensal original, a média por dia útil financeiro e a série com ajuste sazonal do BCB para total, PF e PJ. Inclui variações mensal e anual, acumulados do volume original, histórico, tabela, CSV e imagem. [Fontes, calendário e exemplos](concessoes.md)

## Juro real ex-ante — implementado (15/12/2026)

Em **Juros e crédito**, o Observatório combina as projeções do Focus para a Selic por reunião do Copom e o IPCA mensal nos mesmos 12 meses completos. A série começa em janeiro de 2010 e identifica os cenários com datas de reunião estimadas. A coleta é automática pelo GitHub Actions. [Metodologia e exemplo](juro-real-focus.md)

## Dependências — acompanhamento

Pendente: atualizar a dependência uuid do ExcelJS e validar exportações, conforme [risco e critérios registrados](encerramento-qualidade.md#riscos-e-tarefas-que-permanecem-abertas).
