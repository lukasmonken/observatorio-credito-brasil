# Dashboard no GitHub Pages

O GitHub Pages abre o painel na **Visão geral**. Python continua responsável pela coleta, SQL, validação, inflação, médias e variações. O navegador recebe somente dados públicos da coleta validada.

## Arquitetura

1. As coletas do catálogo principal e da inflação detalhada do IBGE validam os dados e abrem propostas automáticas de atualização na `main`. O GitHub exige as verificações `test` e `build` antes de integrá-las.
2. `Publicar dashboard no GitHub Pages` roda ao término das coletas do catálogo principal, inflação e desocupação regional, inclusive após falha. A publicação de novos dados do IFData ocorre quando a atualização validada chega à `main`.
3. `scripts/build_pages_data.py` gera o manifesto público, o JSON principal, os arquivos separados de inflação e IFData e o Parquet das séries. Os descritores incluem o checksum SHA-256 dos arquivos.
4. `web/build.mjs` confere o SHA-256 do JSON e grava no HTML os cartões da Visão geral, suas referências, fontes e a data da coleta. O resumo usa as mesmas funções de cálculo e formatação do painel interativo. Sem JavaScript, é possível ler os cartões, abrir **Detalhes técnicos** e baixar o JSON. Gráficos e Excel são carregados sob demanda. Não há consulta ao Bacen quando alguém abre ou filtra a página.
5. O deploy depende de testes de cálculo e navegador. Uma falha no build mantém a publicação anterior.

## Política de segurança do navegador

`web/build.mjs` grava em `index.html` uma política de segurança de conteúdo (CSP). O navegador executa somente os scripts do próprio site e se conecta apenas ao site e ao servidor das contas, definido em `web/src/account-server.js`. Scripts injetados na página e envios para outros endereços são bloqueados.

- Os trechos de script de `index.html` são identificados por hash, calculado em cada build. Eventos embutidos, como `onclick="..."`, interrompem o build.
- Estilos embutidos continuam permitidos porque a biblioteca de gráficos depende deles.
- Para usar um novo serviço externo, inclua o endereço na política. Sem isso, a conexão falha.
- O GitHub Pages não permite definir cabeçalhos. Por isso a política não impede que outro site exiba este dentro de uma moldura.

O navegador baixa a base trimestral do [IFData](ifdata.md) apenas ao abrir **Instituições financeiras** (`#ifdata`) e verifica seu SHA-256. `scripts/build_pages_data.py` publica esse arquivo por colunas, com cerca de 2 MB transferidos, e `web/src/ifdata-format.js` o converte de volta em linhas. Os valores são idênticos aos de `data/ifdata/ifdata.json`. O arquivo tem data de coleta própria e fica fora das contagens de séries e observações do catálogo principal.

Os links com filtros usam o fragmento da URL (`#`). Os links antigos para `#panorama` abrem a Visão geral (`#overview`) e preservam o indicador selecionado. Todos os links usam a prévia pública do Observatório, com a data da coleta na descrição e uma imagem institucional sem valores. A imagem publicada em `web/panorama.png` é uma captura de `web/share-card.html` em 1200 × 630 pixels.

Cada publicação troca os arquivos do site. Uma aba aberta antes dela pode pedir um arquivo que não existe mais. Nesse caso, a página se recarrega sozinha, uma vez por versão, na mesma tela e com os mesmos filtros. Falhas de rede são repetidas duas vezes antes de aparecer uma mensagem. O código está em `web/src/version.js`.

O site verifica novas versões a cada cinco minutos e verifica a idade da coleta a cada minuto, inclusive quando nenhum job executa. O checksum detecta corrupção de transporte/publicação, não substitui a segurança da conta GitHub. A publicação não contém banco, arquivos brutos, secrets ou credenciais de backup.

## Funcionalidades preservadas

| Página | Funcionalidades |
|---|---|
| Visão geral | Nove indicadores, detalhes técnicos, histórico por indicador, mudanças da última coleta, crescimento real do crédito e inadimplência |
| Juros e crédito | Segmentos, seleção de séries, cores estáveis, comparação com dois eixos e gráficos separados |
| Composição do crédito | Saldos e participação das modalidades por segmento |
| Instituições financeiras | Busca por nome ou código IFData, comparação no mesmo trimestre e tipo de consolidação, histórico de capital e CSV |
| Inflação | Índices, grupos, itens e recortes regionais disponíveis |
| Trabalho e renda | Ocupação, desocupação e rendimento da PNAD Contínua |
| Setor externo e câmbio | Dólar, reservas, comércio de bens e transações correntes |
| Crescimento e atividade | PIB trimestral e indicadores mensais de atividade |
| Comparação em base 100 | De duas a seis séries, mês-base comum e CSV do recorte |
| Famílias | Endividamento, comprometimento de renda e inadimplência |
| Explorador | Transformações permitidas, período, base 100 no recorte, CSV e Excel com quatro abas |
| Relações | Correlação de Pearson, alinhamento por mês calendário, defasagens de 0 a 24 meses |
| Revisões | Filtros, histórico completo, comparações sem eventos, comparação líquida entre duas coletas e CSV |
| Dicionário | Busca, fonte oficial, unidades, fórmulas, limitações e catálogo JSON |
| Fontes e qualidade | Última tentativa, último sucesso, defasagem, validações e download da base em Parquet |

Os testes comparam resultados JavaScript com o Python. Revisões são mantidas como texto decimal e subtraídas com inteiros de precisão arbitrária; não passam por ponto flutuante. Correlações utilizam tolerância numérica de 1e-12. Valores ausentes continuam ausentes. O Excel contém valores, sem fórmulas executáveis.

## Executar localmente

Requisitos: Python 3.14 e Node.js 22 com npm.

```bash
python -m pip install -r requirements-update.txt
python scripts/build_pages_data.py
python web/tests/parity.py
cd web
npm ci --ignore-scripts
npm test
npm run build
npx playwright install chromium
npm run bulletin
python3 -m http.server 4173 --bind 127.0.0.1
```

Abra `http://127.0.0.1:4173/dist/`. Testar em um subdiretório também verifica a compatibilidade com o caminho do repositório no Pages.

Para testes reais de interface, em outro terminal, pare antes o servidor manual:

```bash
cd web
npx playwright install chromium
npm run test:browser
```

No Linux/CI, use `npx playwright install --with-deps chromium`. A suíte verifica a navegação do painel, seleção e legendas, exportações CSV/Excel, busca, responsividade e falhas de integridade/rede. Diagnósticos ficam nos artifacts `pages-qa-*` por sete dias.

## Ativar a hospedagem

No repositório, **Settings → Pages → Build and deployment → Source → GitHub Actions**. Depois execute **Actions → Publicar dashboard no GitHub Pages → Run workflow** na branch `main`.

[Abrir o painel publicado](https://lukasmonken.github.io/observatorio-credito-brasil/).

Ativar Pages exige administração do repositório. Se `configure-pages` retornar 404, confira essa configuração. Não é necessário criar token ou secret novo. O job de deploy usa apenas `pages: write` e `id-token: write`; pull requests apenas testam e nunca publicam.

## Limites e manutenção

- O site não depende de servidor próprio nem de processamento Python por interação. O tempo de abertura depende da rede, dispositivo, volume dos dados e disponibilidade do Pages.
- Os arquivos são públicos e servidos pelo GitHub. Não adicione dados privados ao snapshot.
- Indisponibilidade geral do GitHub também pode afetar publicação e monitoramento; o backup externo existente continua necessário.
- GitHub Actions pode atrasar agendamentos. A frequência diária não muda a periodicidade econômica das séries.
- O frontend usa Plotly basic e carrega o ExcelJS sob demanda. A exportação XLSX funciona em memória. O CSV é produzido por `web/src/model.js`.
- Mudanças nas fórmulas usadas em Python e no navegador devem preservar os [testes de equivalência](paridade.md).

## Dependências da exportação Excel

O ExcelJS 4.4.0 distribui um arquivo de navegador que já contém uma cópia antiga de `uuid`. Para usar a [versão corrigida](https://github.com/advisories/GHSA-w5hq-g745-h8pq), `web/package.json` fixa `uuid` 11.1.1 somente para o ExcelJS e `web/build.mjs` compila a entrada `exceljs/lib/exceljs.bare.js`. O arquivo intermediário `web/generated/exceljs.cjs` fica fora da publicação. Os adaptadores de `Buffer`, eventos e `process` ficam no módulo de Excel. A exportação dispensa acesso a arquivos locais, proteção por senha e o leitor de CSV do ExcelJS.

Em 18/12/2026, `npm audit` e `npm audit --omit=dev` deixaram de apontar o aviso de `uuid`. Restaram sete entradas relacionadas a dois avisos em dependências do Node, [glob](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) e [unzipper](https://github.com/advisories/GHSA-2756-j7rr-9464). O build rejeita ambos no módulo Excel. As correções estão fora das faixas declaradas pelos pacotes que os utilizam. A [auditoria de 18/12](auditoria-2026-12-18.md#dependências) registra as medidas adotadas e o risco residual.

Ao trocar o ExcelJS, reavaliar o ajuste de versão e a entrada de navegador. Repetir a instalação limpa, a auditoria, o teste de UUID v4 com formatação condicional e os testes de Excel, CSV, PNG e SVG.

## Monitoramento da publicação

O workflow **Monitorar site publicado** executa a cada seis horas (00h23, 06h23, 12h23 e 18h23 UTC; 21h23, 03h23, 09h23 e 15h23 em Brasília), após cada tentativa de publicação em `main` e manualmente em Actions. Uma integração não o dispara na hora, porque o site ainda está na versão anterior. Tentativas de publicação de pull requests não disparam o monitor público. Uma publicação cancelada porque outra a substituiu na fila também não: a conferência fica para a que a substituiu. Uma publicação que falhou continua sendo conferida.

A verificação HTTP consulta o endereço real, o JavaScript/CSS inicial, `site.json` e o arquivo de dados. Exige HTTP 200, limita respostas a 20 MiB, valida checksum SHA-256, estrutura, contagens e códigos das séries. Compara o identificador e metadados da coleta publicada com o manifesto de `main` no início da execução. Não acessa o Bacen nem altera dados.

- `ok`: publicação corresponde à última base válida consultada.
- `pending`: a base do repositório mudou há no máximo uma hora; a publicação pode estar em andamento. Este estado é aviso, não uma confirmação de atualização.
- `alert`: indisponibilidade, resposta inválida, corrupção, arquivos ausentes ou divergência após a tolerância. O job termina com falha.

Se a própria base do repositório tiver mais de 36 horas, o relatório avisa sobre a coleta; isso é separado da saúde da hospedagem. O monitor existente de coleta continua responsável por essa falha. Uma publicação nova que coincida com a leitura pode exigir repetir a checagem, pois a referência é o checkout do início do job.

Em seguida, o Chromium verifica os nove cartões e os três gráficos da Visão geral, abre a seção Crédito do menu, navega para Juros e crédito e confere três séries no gráfico combinado. Quando o monitor roda no próprio push, o site ainda pode servir a versão anterior. Nesse caso, o teste abre a Visão geral pelo menu e verifica os gráficos de crédito e inadimplência. A execução após a publicação já exige a página inicial unificada.

Essa etapa pode reprovar o job mesmo que o relatório HTTP esteja `ok`. Inclui uma repetição para falha transitória. Ela não substitui a suíte completa executada antes do deploy.

Relatório JSON, trace e captura de tela quando houver falha ficam no artifact `pages-monitor-*` por sete dias; o resumo do Actions mostra o estado HTTP e os IDs das bases. As notificações dependem das preferências de notificações do GitHub. Nenhum secret novo é necessário, e as permissões do workflow são somente leitura.

Teste local: `python -m pytest -q tests/test_pages_monitor.py`. Consulta real: `python scripts/monitor_pages.py`. Navegador: dentro de `web`, execute `npx playwright test --config playwright.live.config.mjs` após instalar dependências e Chromium.

Este monitor roda no GitHub Actions: uma indisponibilidade do próprio Actions pode atrasar tanto o deploy quanto a checagem. Não é um serviço externo de disponibilidade contínua.

## Comparação em base 100

A página **Comparação em base 100** permite selecionar de dois a seis indicadores e um período. Cada série é dividida pelo seu valor no primeiro mês comum com valores finitos e diferentes de zero, multiplicando o resultado por 100. Todos os indicadores usam a mesma referência, exibida acima do gráfico. O início efetivo pode ser posterior à data solicitada; sem mês comum, não se desenha um gráfico enganoso.

O valor 120 representa aumento de 20% em relação à base. Para taxas, isso é variação relativa, não mudança em pontos percentuais. Não há correção adicional por inflação, sazonalidade ou diferenças de conceito. Denominadores negativos geram aviso; lacunas posteriores permanecem ausentes, e o fim da cobertura pode variar por série. Taxas mensais de inflação ficam fora dessa comparação: seus acumulados continuam disponíveis no explorador.

O CSV inclui valor original, unidade original, índice normalizado, mês-base e identificador da coleta. Essa normalização não muda as transformações permitidas no explorador nem os dados do snapshot. Testes verificam equivalência entre Python e JavaScript.

## Atalhos de período

Os atalhos **1 ano**, **5 anos** e **10 anos** terminam na última referência disponível na página e contam 12, 60 ou 120 meses, incluindo o último. **Tudo** mostra o histórico completo. O site só oferece as janelas que o histórico cobre por inteiro. Séries com defasagem maior podem ter menos pontos na mesma janela, e as trimestrais têm um ponto por trimestre.

O botão fica marcado enquanto as datas escolhidas coincidem com a janela. O link guarda as datas do início e do fim, não o nome do atalho.

## Próximas divulgações

A Visão geral mostra as seis próximas divulgações do Banco Central e do IBGE, com link para o [calendário completo](calendario.md). As regras e as fontes estão naquela página.

## Links com filtros

Os filtros da página ativa são mantidos no fragmento do endereço (`#pagina?v=1&...`). Abra **Compartilhar análise** e use **Copiar link da análise**, ou copie o endereço do navegador. Se a área de transferência estiver indisponível, o campo do link permite cópia manual.

O link preserva indicadores, período, transformação, segmento, defasagem e filtros de revisões conforme a página. Funciona em uma nova aba, após recarregar e com Voltar/Avançar. Links antigos como `#explorer` continuam válidos. Parâmetros desconhecidos ou malformados são ignorados; os controles usam suas opções válidas e os padrões atuais.

O link guarda a seleção, não congela a coleta. A base disponível ao abrir pode incluir revisões posteriores. Use CSV/Excel para guardar valores e identificação da coleta. Estado visual transitório (zoom, séries ocultadas pela legenda, ordenação/paginação de tabelas) não faz parte do link. A funcionalidade de compartilhamento é específica da interface GitHub Pages.

## Boletim automático de coleta

Após uma coleta publicada com sucesso, `scripts/build_bulletin.py` gera Markdown e JSON em `work/bulletin`, adiciona o texto ao resumo da execução no Actions e inclui os arquivos no artifact da coleta (retenção de sete dias). Falhas na coleta não geram um boletim novo.

No site, abra **Sobre → Fontes e qualidade → Indicadores da Visão geral → Boletim da coleta** para consultar as fontes e baixar os arquivos da última base validada. Avisos operacionais posteriores continuam separados.

O texto é gerado por regras determinísticas a partir do histórico validado. Distingue novas referências, revisões, preenchimentos históricos e inclusão de séries. Uma coleta sem mudanças não repete novidades anteriores; sem comparação disponível, essa limitação é explícita. A variação mensal usa meses consecutivos da base atual e apenas transformações permitidas: diferença em pontos percentuais para taxas ou variação percentual com denominador positivo. Não preenche lacunas nem atribui causas econômicas.

A apresentação curta mostra até oito registros por categoria em ordem SGS/referência; não é um ranking entre unidades diferentes. O JSON contém todos os registros da última comparação nessas categorias. Os arquivos podem ser reproduzidos com `python scripts/build_bulletin.py --output work/bulletin` a partir de um backup restaurado com o histórico. O boletim é um produto derivado, não altera o snapshot nem suas verificações de integridade.

### Verificação complementar da publicação

Após a implantação e na verificação agendada, o navegador abre as abas de imóveis, comércio e modalidades de crédito e confirma que os gráficos aparecem. Também abre os subitens do IPCA na região metropolitana de São Paulo, verifica a cobertura mínima de 36 meses e testa a abertura do formulário de login. O monitor não envia credenciais nem cria contas. O teste HTTP confere os hashes de cada arquivo complementar e dos recortes de inflação por localidade.
