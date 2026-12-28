# Implementações do Observatório

Este documento distingue funcionalidades planejadas de funcionalidades já disponíveis.

| Item | Entrega | Estado |
| --- | --- | --- |
| 1 | Inflação: IPCA, IPCA-15, INPC, IGP-M, INCC-M e nove grupos nacionais do IPCA | [Inflação por localidade](inflacao.md) com 36 meses iniciais e até subitens. A análise do INCC-DI e INCC-10 está em [habitação](habitacao.md). |
| 2 | Composição do crédito: PF/PJ, modalidades e outras aberturas do BCB | Sete modalidades da carteira e [16 recortes de recursos livres](aberturas-credito.md), com saldo, participação, inadimplência, juros e prazos disponíveis. |
| 3 | Comparação em base 100 | Disponível |
| 4 | Compartilhamento dos filtros por URL | Disponível |
| 5 | Boletim automático da coleta, com novas referências, variações e revisões separadas | Implementado |
| 6 | Instituições financeiras e capital | [IFData](ifdata.md) implementado no site com histórico trimestral, comparação entre entidades e CSV |
| 7 | Evolução para Observatório Econômico do Brasil, com navegação por módulos e resumo de indicadores | Visão geral unificada no site em 17/12/2026 |
| 8 | Crescimento e atividade: PIB, IBC-Br, indústria, comércio e serviços | Implementado: PIB trimestral, oito componentes, IBC-Br com e sem ajuste sazonal e três pesquisas mensais; filtros, comparação anual e exportações |
| 9 | Setor externo: balança comercial, câmbio, reservas e contas externas | Implementado: seis séries mensais BCB, filtros, acumulados e exportação. [Comex Stat](comex.md) permite cruzar parceiros e produtos. |
| 10 | Mercado imobiliário e construção: FipeZap, Secovi-SP, INCC, SINAPI e crédito imobiliário | [Imóveis e construção](habitacao.md) com FipeZAP, SINAPI, INCC-M e crédito imobiliário. Secovi-SP e demais variantes do INCC têm consulta externa. |
| 11 | Trabalho e renda: PNAD Contínua nacional | Desocupação nacional e regional, ocupados, desocupados e rendimento real habitual |
| 12 | Exportações prontas para análise: CSV compatível com planilhas e melhoria do Excel existente | Implementado: perfis Excel em português e análise, proteção de textos e planilha formatada com procedência |
| 13 | Personalização e exportação de gráficos com título, números, unidades e fonte | Implementado: prévia, PNG/SVG, título/subtítulo, cores, tema, dimensões, resolução e rótulos |

## Análises e personalização

A rodada de dezembro de 2026 acrescentou [contexto histórico e comparação nominal e real](analises.md), [governos e períodos](periodos.md), [Focus × realizado](juro-real-focus.md) e [painel de favoritos](contas.md). Os cinco recursos utilizam as coletas existentes.

As próximas ideias estão no [projeto do Todoist](https://app.todoist.com/app/project/6hxQrPp3R3HvwRM6). A numeração corresponde à lista de sugestões desta rodada.

| Nº | Ideia |
| --- | --- |
| 6 | Preços de venda e aluguel entre cidades |
| 7 | Calendário econômico automático |
| 8 | Boletim econômico mensal em PDF ([implementado](boletim-mensal.md)) |
| 11 | Comparações internacionais |
| 12 | Ibovespa, CDI, Tesouro Direto e curva de juros |
| 14 | Alertas personalizados |
| 15 | Backup privado das contas e preferências |

Nova seção do menu, **Socioeconômico**, planejada em 28/12/2026. Abre junto com a página de Educação (IBGE e, depois, INEP) e recebe depois servidores públicos e saúde, com nutrição. A seção só entra no menu quando tiver a primeira página pronta.

Ideia registrada em 28/12/2026, ainda sem data: **servidores públicos**. A tabela 4097 do IBGE (PNAD Contínua trimestral) separa empregados do setor público com carteira, sem carteira e militares ou estatutários, no país e nos estados. O [Painel Estatístico de Pessoal](https://www.gov.br/servidor/pt-br/observatorio-de-pessoal-govbr/painel-estatistico-de-pessoal-1) cobre o governo federal. Concursos abertos e previstos ficam de fora por enquanto. Não foi encontrada uma base oficial única, com estados e municípios, que permita coleta automática.

## Ampliações, contas e manutenção

A [área pessoal](contas.md) permite cadastrar um usuário, recuperar o acesso com chave de uso único e guardar favoritos, preferências e filtros. O resumo econômico permanece público. A [calculadora de inflação](calculadora-inflacao.md) e a [pressão financeira das famílias](pressao-financeira.md) entraram em 24/12/2026. O [plano de paridade](paridade.md) define o papel do site e do painel local.

A rotina `update-extensions.yml` verifica as vinte bases de [comércio por estado](comercio-por-estado.md), [tarifas dos bancos](tarifas-dos-bancos.md), [Pix](pix.md), [Tesouro Direto](tesouro-direto.md), [PIB dos estados](pib-estados.md), [câmbio](conversor-moedas.md), [renda por estado](retrato-estado.md), [salário mínimo](clt-ou-pj.md), [países](comparacao-paises.md), [crédito por atividade](credito-por-atividade.md), [calendário do IBGE](calendario.md), [CDI e poupança](cdi-poupanca.md), [emprego formal](emprego-formal.md), [informalidade](informalidade.md), crédito livre, [crédito por estado](credito-por-estado.md), habitação, comércio e [juros por banco](juros-por-banco.md), com o histórico mensal, às 13h51 de Brasília, nas segundas, quartas e sextas. Às terças e quintas, a rotina `update-quotes.yml` coleta só o câmbio e o Tesouro Direto. Cada coletor valida sua própria base. Em caso de indisponibilidade, o painel mantém os valores anteriores daquela fonte e o Actions indica a falha. Só diferenças de conteúdo seguem para publicação com testes e revisão automática.

As propostas abaixo registram a evolução do projeto. A tabela acima e o Todoist indicam o estado atual.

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

Implementado em 09/11/2026 e revisto em 23/12/2026. **Baixar gráfico** abre uma janela com a prévia em destaque e as opções ao lado. Cada alteração refaz a prévia, e o link baixa exatamente essa imagem (PNG ou SVG). As margens seguem o conteúdo, sem espaço reservado para legendas ausentes. Fonte, coleta, período, unidades e eixos integram a composição. Linhas, barras e pontos estão disponíveis nas séries temporais; dispersão mantém seu tipo. Rótulos podem ser ocultos, no último valor ou em todos os pontos até o limite de 60. A exportação usa todas as séries e o intervalo escolhidos nos filtros, preservando lacunas e sem aplicar ocultações/zoom temporários do gráfico principal.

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
3. **Instituições financeiras** permite comparar os indicadores de capital do IFData.
4. **Inflação**: IPCA, IPCA-15, INPC, IGP-M e INCC, com seletor da variante e metodologia.
5. **Crescimento e atividade**: PIB trimestral e seus componentes; IBC-Br, produção industrial, comércio e serviços mensais.
6. **Setor externo e câmbio**: exportações, importações e saldo comercial, parceiros e produtos; PTAX, reservas e balanço de pagamentos em subseções próprias.
7. **Imobiliário e construção**: preços de venda/locação, vendas e lançamentos de imóveis novos, custos de construção e financiamento imobiliário.
8. **Trabalho e renda / Contas públicas / Regiões**: expansões posteriores, sem páginas vazias antes de haver dados validados.

Manter o menu em dois níveis, a responsividade, a fonte servida pelo próprio site e os temas claro e escuro. Usar abas ou subseções dentro de cada módulo para evitar uma navegação com dezenas de itens.

### Sequência proposta, ainda sem cronograma

- Preparar catálogo de múltiplas fontes, com identificadores próprios: nem toda série será identificada por código SGS.
- A Visão geral, a expansão da inflação e os indicadores de atividade já usam APIs públicas documentadas.
- Comex Stat disponível. Avaliar PTAX em recorte específico.
- FipeZAP, SINAPI e INCC-M disponíveis. Outras séries da FGV e Secovi-SP dependem de histórico aberto estável.
- Ampliar trabalho/renda, fiscal e regiões após estabilizar os módulos anteriores.

O [catálogo de fontes e viabilidade](fontes-expansao.md) registra exemplos, formas de acesso e restrições. A ordem é uma proposta para implementação futura, não uma promessa de cobertura integral de cada fonte.

## 6. Instituições financeiras e capital

Na página [Instituições financeiras](https://lukasmonken.github.io/observatorio-credito-brasil/#ifdata), a busca aceita nome ou código IFData. A comparação exige a mesma data-base e o mesmo tipo de consolidação. O histórico trimestral pode ser baixado em CSV.

A primeira entrega cobre os índices de Basileia, Capital Principal e Nível I, o Patrimônio de Referência e os ativos ponderados pelo risco desde março de 2015. A partir de março de 2025, inclui ativo total, patrimônio líquido, carteira de crédito e lucro líquido. [Fontes, unidades e limites de interpretação](ifdata.md)

### Expansões posteriores

- Composição da carteira por PF/PJ, modalidade, atividade econômica e região, conforme relatórios disponíveis.
- Indicadores de qualidade da carteira e rentabilidade, apenas após validar cobertura e fórmulas; distinguir dados publicados de cálculos do Observatório.
- Filtros por segmento e tipo de instituição quando disponíveis no cadastro.

Comparações com mínimos regulatórios dependem da validação dos requisitos de cada entidade e período. O módulo não classifica instituições por segurança ou solvência.

## Visão geral do site — implementada

A página inicial reúne nove cartões. Os seis indicadores da economia são a variação trimestral do PIB com ajuste sazonal, o IPCA em 12 meses, a meta Selic no fim do mês concluído, a desocupação no trimestre móvel, o dólar médio mensal e o saldo mensal de bens do balanço de pagamentos. Os outros três mostram inadimplência das pessoas físicas, endividamento das famílias e comprometimento da renda.

Cada cartão tem sua própria referência. Se faltar o cálculo da última observação, o cartão informa a ausência. O link **Detalhes técnicos** leva a **Fontes e qualidade**, que reúne fontes, códigos e explicações. A página mantém o histórico selecionável, a exportação de imagem, o resumo CSV e os atalhos aos módulos. Links antigos para `#panorama` abrem a Visão geral com a seleção preservada.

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

## Exportações — atualização do ExcelJS (18/12/2026)

O ExcelJS 4.4.0 usa `uuid` 11.1.1 nos testes e no navegador. A validação cobre Excel, CSV, PNG e SVG. [Procedimento e avisos restantes do Node](github-pages.md#dependências-da-exportação-excel)

## Auditoria de 18/12/2026 — revisão concluída

A [avaliação com evidências e critérios de encerramento](auditoria-2026-12-18.md) identificou quatro ações para acompanhar em separado.

- O [backup completo](backup.md) inclui código e insumos da mesma revisão e testa a recuperação do Pages em pasta nova.
- A [conferência do setor externo](conferencia-setor-externo-2026-12.md) identificou as revisões e inclusões. A verificação diária inclui as quatro séries.
- A coleta e a publicação usam a versão atualizada de `filelock`.

A [matriz de paridade](paridade.md) inclui os cálculos do Focus. Os avisos transitivos do ExcelJS continuam documentados para reavaliação na próxima atualização da biblioteca.
