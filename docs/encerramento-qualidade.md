# Encerramento da revisão de qualidade — 03/12/2026

## Escopo e referência

Encerramento do item 21 do Todoist, fases 4 a 7. A solicitação de implementação autoriza a conclusão dos lotes já identificados na revisão de 17/11. A conferência partiu de `579b104a8a357c47e8f97077cbf1e453c5f4680b` (main, PR #126), sem incluir a PR #127 de IBC-Br, que tem entrega independente.

Os sete achados originais já tinham sido corrigidos e integrados. Esta entrega reconcilia esse trabalho com o plano, executa a revisão conjunta e documenta reprodução e manutenção. Não altera fórmulas, dados, catálogo, rotas, interface ou dependências. Os arquivos rastreados dessas áreas foram comparados com a referência via `git diff --exit-code` e permaneceram idênticos.

Snapshot principal: `8e6c5cc5-4cb8-440e-9a88-c5a8ba841887`, corte 01/12/2026, 74 séries e 13.224 observações. Inflação detalhada e dados regionais têm arquivos próprios. Contagens não representam cobertura integral da economia.

## Fases 4 e 5 — lotes conferidos

| Lote | Correções e arquivos principais | Evidência de entrega | Regressão e risco |
|---|---|---|---|
| A: coerência de dados (3 mudanças) | Transformações SQL (`sql/views.sql`); recadastro relacional (`observatorio/db.py`); unidade da cobertura (`sql/views.sql`) | PRs [#75](https://github.com/lukasmonken/observatorio-credito-brasil/pull/75), [#77](https://github.com/lukasmonken/observatorio-credito-brasil/pull/77), compatibilidade CSV [#79](https://github.com/lukasmonken/observatorio-credito-brasil/pull/79) | `test_monthly_view.py` compara SQL/Python e transformações permitidas. `test_catalog_refresh.py` confere colunas/JSON, frequência e lacunas. Risco: consumidores de SQL/CSV; compatibilidade preservada pelos testes. |
| B: publicação (2 mudanças) | Monitor de arquivos secundários (`scripts/monitor_pages.py`); hash estável do pacote (`scripts/build_pages_data.py`) | PRs [#75](https://github.com/lukasmonken/observatorio-credito-brasil/pull/75) e [#83](https://github.com/lukasmonken/observatorio-credito-brasil/pull/83) | `test_pages_monitor.py` simula ausência/corrupção de inflação e Parquet. `test_pages_data.py` verifica identidade do conteúdo e mudança de hash em alteração real. Risco: servir base antiga; teste diferencia conteúdo de horário de build. |
| C: navegação (2 mudanças) | Foco sem troca de rota (`web/index.html`, `web/src/app.js`); links regionais (`web/src/share.js`) | PRs [#80](https://github.com/lukasmonken/observatorio-credito-brasil/pull/80) e [#82](https://github.com/lukasmonken/observatorio-credito-brasil/pull/82) | `web/tests/browser.spec.mjs` verifica foco, histórico, filtros e restauração de trimestre/território em outra página. Risco: links antigos; controles têm fallback e testes de parâmetros inválidos. |

Os lotes foram entregues antes deste encerramento; não foram reaplicados. Para desfazer uma mudança, preparar PR de reversão do commit correspondente, repetir os testes afetados e o build. Reverter os lotes de dados ou publicação reintroduz defeitos conhecidos e exige avaliar consumidores. Para desfazer apenas este relatório, basta reverter o commit documental; não há migração nem alteração de snapshot.

## Fase 6 — resultados da revisão conjunta

Ambiente local: macOS arm64, Python 3.14, Node 22.23.5, dependências dos arquivos de requisitos e package-lock. Resultados observados em 03/12/2026:

| Verificação | Resultado |
|---|---|
| `python -m pytest -q` | 655 aprovados, 1 ignorado, 3 avisos; inclui testes do painel Python local legado |
| PostgreSQL | Ignorado localmente porque `TEST_DATABASE_URL` não foi configurado; CI provisiona PostgreSQL descartável. Não afirmar nova homologação PostgreSQL local. |
| Ruff | Aprovado |
| mypy | Aprovado em 23 arquivos |
| Pacote público e paridade Python/JS | Dados validados; 74 séries e 13.224 observações |
| `npm test` | 25 aprovados |
| `npm run build` | Aprovado |
| `npm run test:browser` | 55 aprovados; Chromium, 40,9 segundos |
| `pip-audit -r requirements-update.txt` | 43 pacotes, nenhuma vulnerabilidade conhecida reportada na consulta |
| `npm audit --json` | Duas entradas moderadas, uma causa transitiva: uuid usado pelo ExcelJS; detalhe abaixo |

Os testes de navegador cobrem rotas, filtros, links, downloads, arquivo adulterado, falha de rede e nova tentativa, estados vazios e acesso sem JavaScript. Sem JavaScript, o site fornece orientação e download da base; não oferece resumo numérico estático. Os testes básicos de largura móvel foram mantidos; refinamento mobile não é prioridade do produto.

O Streamlit não tem mais hospedagem pública. Sua suíte local continua protegendo o código legado; não se reivindica validação de uma segunda hospedagem. Os avisos Python são duas depreciações Pandas e o membro ZIP duplicado criado propositalmente no teste de rejeição de arquivo inseguro.

## Riscos e tarefas que permanecem abertas

**Atualização de 18/12/2026.** O item ExcelJS/uuid descrito na revisão de 03/12 foi resolvido com `uuid` 11.1.1. A [documentação da exportação](github-pages.md#dependências-da-exportação-excel) registra a verificação e os avisos restantes do Node. Os resultados abaixo refletem a auditoria original.

- **Dependência ExcelJS/uuid:** [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq), reportado para uuid anterior a 11.1.1. O aviso descreve v3/v5/v6 com buffer fornecido. O uso encontrado em `exceljs/lib/xlsx/xform/sheet/cf-ext/cf-rule-ext-xform.js` chama v4 sem buffer. Não foi demonstrado caminho vulnerável no uso atual. O relatório conta ExcelJS e uuid separadamente, mas trata-se da mesma causa. Não executar `npm audit fix --force`: a sugestão observada é downgrade para ExcelJS 3.4.0. [Tarefa de atualização e validação das exportações](https://app.todoist.com/app/task/6j6r6RR6F2H5v33c).
- Resumo sem JavaScript/prévias sociais, calendário oficial, ampliação de paridade, revisão continuada de fontes/unidades e auditorias recorrentes mantêm tarefas próprias. Encerrar este ciclo não conclui essas expansões.
- Não houve reconciliação externa de todas as observações, teste de carga, pentest, teste em aparelho físico nem nova publicação nesta revisão. Simulações de falha não provam disponibilidade futura das APIs.
- A PR #127 (IBC-Br) não integra esta referência. Seu merge e a coleta devem ser verificados separadamente.

## Fase 7 — manutenção e reprodução

Executar os comandos da seção de validação do README em ambiente isolado. Para mudanças em cálculos: repetir contrato do catálogo, SQL/Python e comparação do pacote JSON/Parquet. Para mudanças na interface: gerar os dados e a paridade antes do build, repetir modelo e navegador. Em atualização de dependências: repetir auditoria e exportações, especialmente Excel, CSV, PNG e SVG.

`python scripts/update_data.py` consulta fontes e pode promover dados locais: usar apenas para coleta/homologação intencional, nunca como pré-requisito dos testes offline. Usar a automação já existente do GitHub para produção. Após merge, acompanhar os checks obrigatórios; após publicação de dados, conferir a identificação do snapshot e os monitores. Não marcar uma publicação como concluída apenas porque o build local passou.

O relatório histórico de outubro e a referência de novembro são preservados. Esta revisão encerra a conferência dos sete achados e a documentação do ciclo, com os riscos residuais explicitados; não equivale a certificação de ausência de defeitos.
