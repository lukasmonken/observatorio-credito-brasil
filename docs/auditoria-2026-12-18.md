# Auditoria do Observatório Brasil · 18/12/2026

**Prioridade de recuperação.** O ZIP externo permite restaurar as 78 séries principais. A geração do site parou na verificação do IFData quando usamos apenas esse ZIP e o código. A reconstrução funcionou depois de recuperar as cinco bases complementares e o registro de monitoramento pelo Git. A primeira melhoria recomendada é poder fazer essa recuperação mesmo se o repositório ficar indisponível.

**Prioridade para os dados.** À tarde, o Banco Central já informava 35 valores diferentes e quatro referências novas em relação à coleta da manhã. Todas as diferenças estavam em quatro séries do setor externo. A verificação decisiva é comparar a próxima coleta com as [39 ocorrências registradas](evidencias/2026-12-18/setor-externo.csv).

A referência desta revisão é o [commit `a7adce1`](https://github.com/lukasmonken/observatorio-credito-brasil/tree/a7adce185f0f53c9e82af8f83a3e409648b9299a), com [manifesto `ed1b1adb`](https://github.com/lukasmonken/observatorio-credito-brasil/blob/a7adce185f0f53c9e82af8f83a3e409648b9299a/data/processed/ed1b1adb-57a0-467e-b93d-2ed7e92e93a6/manifest.json) de 18/12. O site público roda no GitHub Pages. O Streamlit continua disponível para uso local e testes. A auditoria preservou os dados, o código da aplicação, as dependências e as automações.

## Prioridades e critérios de encerramento

P1 indica risco de perder a capacidade de recuperar o serviço. P2 indica uma verificação ou correção com impacto delimitado. P3 indica acompanhamento de controles existentes. A prioridade reflete as condições de uso observadas.

| Prioridade | Risco observado | Evidência necessária para encerrar |
| --- | --- | --- |
| P1 | [Recuperação incompleta](#recuperação-do-site). A cópia do catálogo central depende do Git para reconstruir o painel inteiro. | Recuperar em pasta vazia o código identificado e todas as bases a partir de cópias independentes. Conferir hashes, revisões, geração do Pages e navegação nas 16 rotas. |
| P2 | [Setor externo](#conferência-com-o-banco-central). A manhã e a tarde do mesmo dia têm versões diferentes dos dados. | Conferir o próximo identificador de coleta, a entrada de novembro nas quatro séries e o histórico das 35 diferenças. Explicar qualquer nova revisão na fonte antes de atribuir erro ao painel. |
| P2 | [Bloqueio de gravações](#dependências). Há avisos para a versão instalada de `filelock`. | Atualizar em mudança própria, repetir a auditoria, os testes de concorrência e a suíte completa com PostgreSQL. Verificar a publicação em ambiente isolado. |
| P2 | [Abertura do boletim](#testes-e-interface). A expansão de Detalhes técnicos pode se perder durante o carregamento. | Preservar a abertura e o foco ao trocar o resumo inicial pelo interativo. Testar com a resposta de dados atrasada e baixar o Markdown sem reabrir o painel. |
| P3 | [Paridade de cálculos](#recuperação-do-site). O Focus tem pequenas diferenças numéricas entre ambientes. | Registrar a tolerância por cálculo, executar a mesma entrada nos ambientes suportados e garantir o mesmo valor exibido e exportado na precisão declarada. |
| P3 | [Dependências transitivas](#dependências) e [acervo histórico](#histórico-e-controles). Persistem limites na instalação e na recuperação de versões antigas. | Reavaliar os avisos na próxima atualização do ExcelJS. Validar instalações com hashes e comprovar a restauração por ID antes de reduzir o acervo. |

## Conferência com o Banco Central

A [coleta principal](https://github.com/lukasmonken/observatorio-credito-brasil/actions/runs/50284763718) terminou às 08h25 de Brasília, com 78 sucessos e nenhuma falha. O [catálogo](https://github.com/lukasmonken/observatorio-credito-brasil/blob/a7adce185f0f53c9e82af8f83a3e409648b9299a/data/processed/ed1b1adb-57a0-467e-b93d-2ed7e92e93a6/catalog.csv) inclui 67 séries mensais, dez trimestrais e uma diária. As 14.017 linhas incluem os meses fechados da Selic. As bases de inflação detalhada, trabalho regional, Tesouro, Focus e IFData têm contagens próprias.

Entre 14h52 e 14h54, a conferência pontual das 78 séries encontrou **13.982 valores iguais, 35 valores diferentes e nenhum período publicado ausente no SGS**. Havia ainda quatro valores de novembro fora da versão da manhã. As 74 séries restantes coincidiram em todo o intervalo publicado. [Conferência por série](evidencias/2026-12-18/series.csv) · [Valores por referência em US$ milhões](evidencias/2026-12-18/setor-externo.csv)

| Série SGS | Diferenças de janeiro a outubro de 2026 | Outubro na coleta | Outubro na consulta | Novembro na consulta |
| --- | ---: | ---: | ---: | ---: |
| [22701 · Transações correntes](https://api.bcb.gov.br/dados/serie/bcdata.sgs.22701/dados?formato=json&dataInicial=01%2F01%2F2026&dataFinal=30%2F11%2F2026) | 10 | −3.965,7 | −4.148,5 | −4.375,2 |
| [22707 · Saldo comercial de bens](https://api.bcb.gov.br/dados/serie/bcdata.sgs.22707/dados?formato=json&dataInicial=01%2F01%2F2026&dataFinal=30%2F11%2F2026) | 9 | 8.487,8 | 8.305,6 | 6.877,5 |
| [22708 · Exportações de bens](https://api.bcb.gov.br/dados/serie/bcdata.sgs.22708/dados?formato=json&dataInicial=01%2F01%2F2026&dataFinal=30%2F11%2F2026) | 8 | 37.887,0 | 37.776,0 | 35.204,0 |
| [22709 · Importações de bens](https://api.bcb.gov.br/dados/serie/bcdata.sgs.22709/dados?formato=json&dataInicial=01%2F01%2F2026&dataFinal=30%2F11%2F2026) | 8 | 29.399,2 | 29.470,4 | 28.326,5 |

Uma segunda leitura de janeiro a novembro confirmou as 39 ocorrências às 14h54. O [calendário usado pelo painel](monitoramento.md) marcava 18/12 como limite de acompanhamento para essas séries. A divergência é compatível com uma atualização no mesmo dia. A consulta não determina a hora em que o BCB alterou os valores. A [rotina diária](../.github/workflows/update-data.yml) tem início previsto às 19h17 de Brasília, sujeito à fila do GitHub.

**Método.** Consultamos os códigos com o [cliente SGS](../observatorio/client.py) desde janeiro de 2010 até o corte do manifesto. Comparamos o campo `original` do JSON por código e período em aritmética decimal. Agrupamos trimestres pelo mês inicial e a Selic pelo último valor diário de cada mês fechado. A contagem de referências extras considera os períodos concluídos da série diária e das trimestrais. As consultas posteriores podem refletir novas revisões. O SGS de valores não confirma as unidades nem os cálculos derivados.

O [relatório de qualidade](https://github.com/lukasmonken/observatorio-credito-brasil/blob/a7adce185f0f53c9e82af8f83a3e409648b9299a/data/processed/ed1b1adb-57a0-467e-b93d-2ed7e92e93a6/quality.csv) registra 14 alertas de variação em 61 mudanças acima de dez vezes a mediana das diferenças absolutas. Todas as observações dessas 14 séries coincidiram com o SGS. O controle [preserva os valores](../observatorio/quality.py). A [conferência automática](../scripts/reconcile_indicators.py) segue limitada ao último ponto de saldo de crédito, concessões, dólar e PIB. Os quatro pontos conferiram nesta revisão.

## Recuperação do site

O [envio externo](https://github.com/lukasmonken/observatorio-credito-brasil/actions/runs/50286486615), o [monitor do backup](https://github.com/lukasmonken/observatorio-credito-brasil/actions/runs/50310211582) e o [monitor da coleta](https://github.com/lukasmonken/observatorio-credito-brasil/actions/runs/50304815545) concluíram com sucesso. O [exportador](../scripts/backup_data.py) guarda o ponteiro, a versão ativa e suas revisões. O [teste de recuperação](../scripts/restore_backup.py) abre o Streamlit local.

1. Geramos um ZIP local da versão ativa e o restauramos em pasta nova com o SHA-256 informado pelo exportador. A restauração devolveu o mesmo ID, as 78 séries e as 14.017 linhas. O ensaio local usou um ZIP novo, sem baixar a cópia privada do Drive.
2. Com o código da revisão e os dados recuperados, `scripts/build_pages_data.py` gerou o pacote principal. O [build do navegador](../web/build.mjs) bloqueou a publicação por falta do IFData.
3. Acrescentamos do mesmo commit `data/focus`, `data/ifdata`, `data/inflation`, `data/regional`, `data/treasury` e `data/processed/monitoring.json`. O site foi gerado e os seis arquivos de dados coincidiram byte por byte com a geração local anterior.
4. Comparamos a restauração também com o [manifesto público](https://lukasmonken.github.io/observatorio-credito-brasil/site.json) da [publicação auditada](https://github.com/lukasmonken/observatorio-credito-brasil/actions/runs/50351588700). Os seis arquivos públicos passaram nos respectivos SHA-256. Os três arquivos de inflação, o IFData e o Parquet coincidiram byte por byte com os locais.

O JSON principal público `data-c7804098c6637f24.json` difere do local `data-835aa985b2bcb288.json` em apenas 21 números [calculados no Focus](../observatorio/focus.py). São oito taxas nominais, seis projeções de IPCA e sete taxas reais. A diferença máxima foi de 3 × 10⁻¹⁵ ponto percentual, sem efeito a duas casas. As 14.017 linhas principais são idênticas. O horário de geração pertence ao arquivo separado `site.json`.

## Dependências

[Inventário de avisos por pacote e versão](evidencias/2026-12-18/avisos.csv). Os resultados refletem as bases consultadas em 18/12. A presença de um aviso requer verificar qual função o projeto usa e em que condições.

- **Python.** O `pip-audit` de `requirements-update.txt` consultou 46 pacotes e apontou 30 avisos em `filelock` 4.2.4. A aplicação usa `FileLock` na [publicação](../scripts/update_data.py), no [pipeline](../observatorio/pipeline.py) e no [SQLite](../observatorio/db.py). Um [aviso para Unix](https://github.com/advisories/GHSA-386w-3w6q-9c53) depende de outra conta conseguir criar o arquivo de bloqueio no mesmo diretório. A auditoria não demonstrou acesso desse tipo no ambiente de publicação. Manter os diretórios de gravação privados.
- **Candidata testada.** Em uma cópia temporária, mantivemos 45 pacotes nas mesmas versões e trocamos apenas `filelock` por [4.3.0](https://pypi.org/project/filelock/4.3.0/). A consulta retornou zero avisos e três testes de concorrência e publicação passaram. O projeto continua em 4.2.4.
- **ExcelJS.** Após instalação limpa, as duas auditorias npm apontaram sete entradas, cinco moderadas e duas altas, originadas em [glob 7.2.3](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) e [unzipper 0.10.14](https://github.com/advisories/GHSA-2756-j7rr-9464). O [build](../web/build.mjs) impede a inclusão de ambos no módulo Excel do navegador. O risco residual está nas ferramentas Node e em usos futuros de caminhos ou arquivos externos. As versões corrigidas excedem as faixas declaradas pelas dependências. O aviso de `uuid` foi resolvido na [alteração #196](https://github.com/lukasmonken/observatorio-credito-brasil/pull/196).
- **Automação.** As 43 referências externas em `uses` dos workflows estão fixadas por SHA completo. A [CI](../.github/workflows/ci.yml) valida hashes da cadeia HTTP. As instalações de atualização e desenvolvimento ainda não exigem hashes de todos os pacotes.

## Testes e interface

| Verificação | Evidência de 18/12 |
| --- | --- |
| Python local, macOS e Python 3.14 | 880 aprovados, um ignorado por falta de PostgreSQL de testes e 88% de cobertura. Dois avisos do pandas e um ZIP duplicado intencional. Ruff aprovado e mypy sem erros em 31 arquivos. |
| [CI da alteração #196](https://github.com/lukasmonken/observatorio-credito-brasil/actions/runs/50350884575/job/155327529483) | 881 aprovados com PostgreSQL 17 e 89% de cobertura. A árvore testada e o commit integrado têm o mesmo conteúdo. |
| Site restaurado, Node 24 e Chromium | 43 testes do modelo aprovados. No navegador, 92 de 93 na primeira execução e 93 de 93 na repetição sem alterações. |
| [Pages em Linux e Node 22](https://github.com/lukasmonken/observatorio-credito-brasil/actions/runs/50351588700/job/155329992649) | Dez testes do pacote e 93 testes de navegador aprovados. O [monitor público](https://github.com/lukasmonken/observatorio-credito-brasil/actions/runs/50352145309/job/155331929149) verificou disponibilidade, integridade e renderização. |

**Falha reproduzida.** O [teste do boletim](../web/tests/browser.spec.mjs#L375) excedeu 30 segundos uma vez. Em três tentativas controladas, atrasamos a resposta de `site.json`, abrimos **Detalhes técnicos** em [Visão geral](../web/index.html#L58) e liberamos a resposta. A [substituição do conteúdo](../web/src/app.js#L1821) fechou a seção nas três tentativas. O Markdown foi baixado após reabri-la. A repetição bem-sucedida da suíte deixa esse caso em aberto.

## Histórico e controles

- A árvore contém 94 diretórios com manifesto, 832 arquivos e 354,2 MiB lógicos de versões em `data/processed`, excluindo os dois JSON da raiz. Dois manifestos de outubro, `current` e `7fdc181e`, não declaram hash de `catalog.json`. Ao recuperar esses registros, conferir o catálogo com o commit de origem. O manifesto ativo registra o hash. Aplicar os [critérios de retenção](retencao-snapshots.md) antes de qualquer remoção.
- `collect_bridge.mjs` estava citado na [auditoria de outubro](auditoria.md). A busca por nome na pasta local de dados do projeto, no histórico Git disponível e na árvore principal do arquivo Git local de 15/12 não encontrou esse auxiliar. Nenhuma exclusão foi proposta.
- O [resumo sem JavaScript e a prévia de compartilhamento](../web/tests/public-summary.spec.mjs) têm testes. A paridade Python/JavaScript cobre [casos selecionados](../web/tests/parity.py). A verificação desta data não inclui teste de carga, auditoria de infraestrutura ou reconciliação de cada fonte complementar com seu produtor.

## Como repetir

Usar a [revisão auditada](https://github.com/lukasmonken/observatorio-credito-brasil/tree/a7adce185f0f53c9e82af8f83a3e409648b9299a) em ambiente isolado e seguir a [validação do projeto](../README.md#validação-conjunta-da-interface-e-dos-dados). Para testar a recuperação, seguir o [procedimento do ZIP](backup.md#recuperação-isolada-e-teste-automático) em destino novo e repetir os passos acima. Para as verificações de dependências e a amostra de quatro séries, executar na raiz com os requisitos instalados. A última consulta acessa os serviços públicos e grava o relatório local em `work/reconciliation.json`.

```sh
python -m pip_audit -r requirements-update.txt
npm --prefix web audit --json
npm --prefix web audit --omit=dev --json
python -m scripts.reconcile_indicators
```

As auditorias de dependências podem retornar código de saída diferente de zero quando há avisos. A conferência integral desta data está nos CSVs anexos. A [revisão de 03/12](encerramento-qualidade.md) mantém as evidências e os limites daquele ciclo.
