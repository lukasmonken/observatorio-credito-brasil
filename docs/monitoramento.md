# Monitoramento da atualização

## Resumo para o responsável

O site se atualiza sozinho. O fluxo **Vigiar e recuperar a operação** confere todas as rotinas no minuto 37 de cada hora. O GitHub costuma atrasar esse horário, e na prática a conferência ocorre a cada seis horas, em média.

### O que se resolve sozinho

| Situação | O que o sistema faz |
| --- | --- |
| Falha na coleta do Focus, Tesouro, IFData, inflação, desocupação regional, câmbio, Tesouro Direto, crédito livre, crédito por estado, juros por banco, empregos formais, informalidade, imóveis ou comércio exterior | Repete depois de uma hora, até três disparos em 24 horas |
| Falha no backup, na publicação do site ou no arquivamento mensal | Repete com a mesma regra |
| Falha temporária na coleta do Banco Central | Repete após 1, 3 e 6 horas, conforme a [regra própria](#recuperação-automática-do-sgs) |
| Coleta do Banco Central que falhou sem registrar o resultado na `main` | Refaz a coleta após seis horas, dentro do mesmo teto diário |
| Coleta concluída sem uma publicação do site depois dela | Publica o site após uma hora |
| Proposta de coleta que não pôde ser integrada | Fecha a proposta e apaga a branch. A repetição abre outra |

Durante uma falha, o site continua no ar com os últimos dados válidos.

### Atualizações de dependências

De segunda a sexta, às 6h43 de Brasília, o fluxo **Integrar atualizações de dependências** procura propostas do Dependabot e integra no máximo uma por execução. A proposta precisa cumprir todas as condições:

- foi criada pelo Dependabot, com assinatura válida e sem alterações de outra autoria;
- passou nos testes da aplicação e do site;
- muda só números de versão nos arquivos de requisitos do Python ou em `package.json` e `package-lock.json`;
- mantém o primeiro número da versão. De 1.2 para 1.3 entra; de 1.9 para 2.0, não. Pacotes na série 0.x também entram quando muda o segundo número, porque os testes cobrem essas ferramentas;
- no npm, vem do registro oficial, com código de integridade, e não traz um novo script de instalação.

A rotina aplica a mudança sobre a `main` atual, abre outra proposta, repete todos os testes e só então integra. Se um teste falhar, nada muda no site. Se houver uma coleta em andamento ou na fila, a integração fica para a execução seguinte, para não mudar a base no meio da coleta. O Dependabot só propõe versões publicadas há pelo menos sete dias.

Continuam manuais as versões que mudam o primeiro número e as atualizações do GitHub Actions, que alteram rotinas com acesso a credenciais. Para suspender a integração automática, abra o fluxo em Actions e use **Disable workflow**. O vigia avisará que a rotina está desativada.

### Quando chega aviso

O vigia mantém uma única issue aberta, com a etiqueta `operacao-automatica` e atribuída ao dono do repositório. Ela diz o que parou, desde quando, o que o visitante vê e se é preciso agir. O texto só muda quando a lista de problemas muda, e um problema novo gera também um comentário, para que o GitHub notifique. Quando tudo volta ao normal, o vigia comenta e fecha a issue.

| Motivo do aviso | Limite |
| --- | --- |
| Conferência do site publicado sem sucesso | 36 horas |
| Banco Central, inflação, desocupação regional, publicação, backup ou demais conferências sem sucesso | 72 horas |
| Focus, Tesouro, crédito livre, imóveis, comércio exterior ou integração de dependências sem sucesso | 120 horas |
| Câmbio e Tesouro Direto às terças e quintas sem sucesso | 168 horas |
| IFData sem sucesso | 240 horas |
| Arquivamento mensal das coletas antigas sem sucesso | 960 horas |
| Rotina desativada ou removida | Imediato |
| Dado antigo na fonte, em dias após o fim do período | Focus 15, contados da pesquisa; juros por banco 60, por causa da taxa mensal dos imóveis, e histórico de juros por banco 45; crédito por estado 75; empregos formais 90; informalidade 90; inflação e comércio exterior 60; crédito livre e imóveis 75; Tesouro 90; desocupação regional 180; IFData 215; PIB dos estados 1.100, porque cada ano sai em novembro do segundo ano seguinte |
| Arquivo de dados ausente ou ilegível | Imediato |

A coleta de terça e quinta, só com câmbio e Tesouro Direto, fica em uma rotina própria. Assim, o sucesso dela não conta como sucesso das vinte fontes coletadas às segundas, quartas e sextas.

Fechar a issue à mão não desliga o aviso: se o problema continuar, a próxima conferência abre outra. Se o próprio vigia falhar, a execução fica vermelha no Actions.

### O que só o dono faz

- Renovar a autorização do Google Drive ou liberar espaço, conforme [o guia do backup](backup.md#autorização-inicial-necessária).
- Reativar uma rotina desativada, em Actions, com **Enable workflow**.
- Pedir a correção do coletor se a fonte mudar de formato. O aviso de dado antigo ou a falha repetida indicam esse caso.
- Manter o aplicativo do GitHub que integra as coletas instalado e com sua chave válida.
- Escolher as notificações da conta. Os e-mails de falha do Actions ficam em **GitHub → Settings → Notifications → Actions**. Desligue-os só depois de ver o vigia abrir e fechar uma issue de verdade: se o próprio vigia falhar, o e-mail é o único aviso.

O vigia depende do GitHub. Uma indisponibilidade geral do serviço ou a suspensão dos agendamentos não gera aviso.

As regras ficam em `scripts/watch_operations.py`. O comando `plan` só lê e mostra a situação; `apply` dispara as repetições e atualiza a issue.

## Como funciona a conferência da coleta

O monitoramento distingue três situações: falha da coleta ou publicação, ausência de execução e defasagem da referência econômica. Não altera indicadores nem a periodicidade de divulgação do Bacen.

## Onde consultar

- **Painel → Fontes e qualidade:** última tentativa, último sucesso, duração, etapa, códigos das séries com falha e tabela de atualidade das séries.
- **GitHub Actions → Atualizar dados do Bacen:** execução diária, resumo operacional e evidências técnicas.
- **GitHub Actions → Monitorar atualização do Bacen:** verificação independente a cada seis horas.

O painel mostra um aviso global após 36 horas sem atualização validada ou quando o estado registrado indica falha. No Pages, o navegador reavalia a idade da coleta enquanto a página está aberta. O workflow de monitoramento também executa com o painel fechado.

## Registro da tentativa

`data/processed/monitoring.json` guarda status, início, término, duração, último sucesso, etapa e códigos das séries que falharam. Horários são armazenados com fuso UTC e apresentados em Brasília. A duração vai do início da preparação até o registro do resultado, incluindo instalação, testes e coleta; não inclui o envio ao GitHub.

O workflow registra o resultado com `if: always()`. Quando há falha antes da publicação, envia apenas o arquivo de monitoramento, preservando o snapshot publicado. Em caso de sucesso, envia juntos o snapshot validado e o estado operacional. Uma recuperação limpa os códigos de falha anteriores. Não são publicados tokens, caminhos de erro ou stack traces nesse resumo; detalhes ficam nos logs e artifacts por sete dias.

O estado em andamento é local ao runner; o painel recebe a tentativa concluída após a integração da proposta automática na `main`. Se a execução for interrompida ou a publicação da proposta falhar, esse resumo pode não chegar ao site. Por isso o verificador independente também consulta a conclusão real do workflow na API do GitHub.

Antes da primeira execução instrumentada, o painel usa a data de criação do snapshot como referência do último sucesso e informa que os detalhes da tentativa não estão registrados. Não inventa duração ou horário de tentativa.

## Verificação independente

`.github/workflows/monitor-data.yml` executa às **21h47, 03h47, 09h47 e 15h47 de Brasília** (cron UTC `47 0,6,12,18 * * *`). Também é acionado após a conclusão do workflow diário, para detectar falhas sem esperar a próxima janela de seis horas. O workflow diário permanece às 19h17 de Brasília.

`scripts/monitor_update.py check` verifica:

- Mais de 36 horas sem sucesso registrado na base publicada.
- Falha ou cancelamento na última execução do job diário, inclusive falha na integração da proposta.
- Nenhuma execução do job diário nas últimas 36 horas.
- Execução pendente ou em andamento há mais de uma hora.
- Metadados inválidos ou impossibilidade de consultar a API (o verificador termina com erro, sem declarar estado saudável).

O verificador tem apenas `contents: read` e `actions: read`. Usa o token efêmero do GitHub Actions, com timeout na consulta. Não precisa de senha, token pessoal, serviço pago nem dependências Python adicionais.

Falhas aparecem em vermelho no Actions e no resumo da execução. Notificações por e-mail/web dependem das preferências da conta em **GitHub → Settings → Notifications → Actions**. Este recurso não configura a conta do usuário nem envia mensagens externas por conta própria.

Com verificação a cada seis horas, a detecção pode ocorrer até aproximadamente seis horas depois do limiar de 36 horas, mais eventuais atrasos do agendador. Como ambos os jobs dependem do GitHub, indisponibilidade geral ou desativação dos agendamentos exige verificação externa/manual. Isso não é uma garantia de disponibilidade contínua.

## Recuperação automática do SGS

O cliente tenta cada consulta até três vezes. Se a coleta continuar incompleta por falhas temporárias, o fluxo **Vigiar e recuperar a operação** verifica a situação no minuto 37 de cada hora. O GitHub pode atrasar a execução. As esperas mínimas de 1, 3 e 6 horas contam a partir do fim de cada tentativa com falha. O agendador não mantém uma máquina em espera.

| Situação | Decisão |
| --- | --- |
| Todas as falhas se devem a HTTP 429 ou 5xx, tempo esgotado, conexão interrompida ou JSON ilegível | Verificar o prazo e a última execução na `main` |
| Falha de certificado TLS, formato dos registros, qualidade, testes, integração da proposta ou cancelamento | Preservar o alerta e investigar a causa |
| Coleta em andamento, diagnóstico superado, sem classificação ou com 24 horas de idade | Não disparar |
| Sucesso ou três recuperações já executadas | Encerrar o ciclo. A próxima coleta regular ou manual inicia outro ciclo |

O diagnóstico registra `retryable`, `retry_count`, `workflow_run_id` e `workflow_run_attempt`. A verificação exige a mesma execução e tentativa no GitHub e no diagnóstico publicado. Somente o job de disparo recebe `actions: write`. Ele usa o token temporário do GitHub para solicitar **Atualizar dados do Bacen** por `workflow_dispatch` na `main`. O verificador e o coletor mantêm suas permissões de leitura. A verificação feita no push do arquivo de recuperação apenas testa a instalação.

O coletor serializa os trabalhos em `bacen-daily` e confere a origem novamente após sair da fila. Cada tentativa consulta todo o catálogo em uma área isolada e passa pelas mesmas validações da coleta diária. O fluxo de publicação por proposta, o Pages, os alertas e o backup continuam vinculados ao resultado da coleta. Uma falha preserva a base anterior e o horário do último sucesso.

Para uma coleta manual independente, deixe `retry_of` vazio. Para conferir se há uma recuperação vencida e dispará-la caso elegível, execute **Vigiar e recuperar a operação** na `main`. Os resumos no Actions indicam o número de recuperações usadas e o resultado da verificação.

## Atualidade da fonte

A coleta e a tabela usam a última referência com valor numérico, incluindo zero. A idade é a diferença em dias corridos entre a data em Brasília e o fim do mês ou trimestre, com mínimo zero. O primeiro dia do período serve para identificar a referência na base.

Na coleta diária, `observatorio/bcb_calendar.py` consulta as [agendas do BCB](https://www.bcb.gov.br/acessoinformacao/calendariobc_ics) e grava as datas por grupo e mês de divulgação em `summary.release_calendar` no manifesto. A [agenda das notas](https://www.bcb.gov.br/estatisticas/notas_calendario) e a [agenda de indicadores](https://www.bcb.gov.br/estatisticas/calendario_indicadores) permitem conferir as datas. As agendas indicam o dia do evento. O Observatório estima a referência correspondente pelas regras em `observatorio/freshness.py`.

| Grupo | Limite para aguardar a próxima referência |
| --- | --- |
| Crédito, estatísticas fiscais e fluxos do setor externo | Dia da nota no mês seguinte ao da próxima referência esperada. Câmbio e reservas seguem o catálogo. |
| IBC-Br | Dia da divulgação no segundo mês após a próxima referência esperada. |
| [Comprometimento de renda (29034)](https://dadosabertos.bcb.gov.br/dataset/29034-comprometimento-de-renda-das-familias-com-o-servico-da-divida-com-o-sistema-financeiro-nacion) e [endividamento (29037)](https://dadosabertos.bcb.gov.br/dataset/29037-endividamento-das-familias-com-o-sistema-financeiro-nacional-em-relacao-a-renda-acumulada-dos) | Oito semanas após o fechamento da próxima referência esperada. Se a nota de crédito do segundo mês seguinte vier depois, aguarda-se a nota. A [nota de novembro de 2026, página 4](https://www.bcb.gov.br/content/estatisticas/hist_estatisticasmonetariascredito/202611_Texto_de_estatisticas_monetarias_e_de_credito.pdf#page=4) exemplifica a diferença de referência. |
| [Selic (432)](https://dadosabertos.bcb.gov.br/dataset/432-taxa-de-juros---meta-selic-definida-pelo-copom) | Primeiro dia após o fechamento do próximo mês, para incluir a coleta daquele dia. |
| Demais séries | `max_lag_days` do catálogo após o fim do período observado. |

Uma agenda indisponível, inválida ou com dias distintos no mesmo mês não interrompe a coleta. Para esse grupo, vale o limite do catálogo, preservando as oito semanas das duas séries de famílias. A coluna Critério identifica a regra aplicada, inclusive em bases antigas sem agenda.

O aviso “Acima do limite” só aparece no dia seguinte ao limite, após a janela da coleta noturna. Ele orienta a conferência da série. A falha de coleta tem monitor próprio. O painel recalcula a situação com a data de consulta, enquanto as validações da execução preservam a avaliação na época da coleta.

## Diagnóstico e recuperação

1. Abra a execução com falha no Actions e identifique a etapa.
2. Se a falha for de coleta/validação, consulte os códigos no painel e os artifacts da execução. A última base válida deve continuar disponível.
3. Se for de publicação, confira a proposta automática da coleta, seus testes e as permissões do aplicativo. O monitor independente detecta a conclusão com falha mesmo quando o painel ainda mostra a tentativa anterior.
4. Corrija a causa e execute **Atualizar dados do Bacen → Run workflow**. A nova tentativa continua sujeita às mesmas validações; não edite o snapshot para contorná-las.
5. Depois do sucesso, execute **Monitorar atualização do Bacen → Run workflow** para confirmar a recuperação.

## Código e testes

`observatorio/monitoring.py` lê/valida metadados e calcula os estados. `scripts/monitor_update.py` registra início/fim e consulta as execuções. O site apresenta os resultados em **Fontes e qualidade**.

Os testes cobrem o limiar de 36 horas, falhas com base recente, interrupções, execução ausente ou presa, recuperação, preservação do último sucesso, ausência/erro de metadados, omissão de detalhes internos e separação entre defasagem da fonte e falha operacional. A interface é testada mantendo os gráficos disponíveis em caso de falha.

## Backups

O backup possui monitor independente, **Monitorar backups no Google Drive**.
Uma coleta saudável não comprova cópia externa saudável. Consulte
[Backup dos dados — monitoramento independente](backup.md#monitoramento-independente-do-backup)
para limites, horários, relatório de última tentativa/sucesso e limitações.

## Resumo da última atualização no painel

Em **Visão geral → O que mudou na última atualização**, o painel compara a base
publicada com sua antecessora usando o histórico validado já armazenado no
snapshot. Mostra valores revisados, novas referências, preenchimentos de lacunas
históricas e observações de séries incluídas, além do número de indicadores
atingidos e uma tabela por indicador. A exportação CSV contém somente eventos
dessa comparação, com mês de referência, valores anterior/novo, diferença,
unidade, data de detecção e identificadores das duas coletas.

As contagens são de observações (série × mês), não de meses únicos nem de séries.
Uma série pode apresentar novas referências e revisões na mesma coleta. Valores
derivados não são comparados. Sem mudanças, o resumo mostra zero e informa que a
comparação foi feita; sem histórico disponível, mostra indisponibilidade, não
zero. Eventos anteriores continuam na página Histórico de revisões e não entram
nas contagens da última coleta. O horário é exibido em Brasília e representa a
detecção, não uma data oficial de divulgação. Uma tentativa que falhou não gera
um novo resumo: permanece a última base publicada, junto ao alerta operacional.

## Comparar duas coletas escolhidas

Em **Histórico de revisões → Comparar duas coletas**, selecione a coleta inicial
e a final e clique em **Comparar coletas**. A inicial precisa preceder a final.
As opções cobrem a base inicial do acompanhamento e todas as comparações
registradas desde então. Os horários de registro aparecem em Brasília; não são
horários oficiais de divulgação. Não há reconstrução de coletas anteriores à
base inicial acompanhada.

A comparação usa a cadeia validada de eventos do snapshot atual. Para cada
série/mês que mudou no intervalo, usa o valor anterior ao primeiro evento e o
valor final do último. Verifica a continuidade dos valores intermediários e faz
a subtração decimal exata. Não exige cópias antigas de analytics.csv e continua
disponível em um backup restaurado que contenha esse histórico.

O resultado separa **revisões líquidas** (observação existente na coleta inicial)
e **observações adicionadas** (ausentes na inicial, presentes na final). Adições
incluem novos meses, preenchimentos históricos e séries novas; uma observação
adicionada e revisada no intervalo continua sendo uma adição. Não se infere a
classificação de avanço/lacuna a partir de um evento intermediário, pois a última
referência da série pode ter avançado durante o intervalo.

Se um valor foi de 1 para 2 e depois voltou a 1, não há diferença líquida entre
as pontas. As duas revisões continuam no histórico completo. A tabela e o CSV
mostram referência, valores inicial/final, diferença, unidades e identificadores
das duas coletas. O CSV mantém precisão decimal e pode ser exportado mesmo sem
alterações, nesse caso apenas com o cabeçalho. O horário de consulta não é
registrado como nova detecção da fonte. Nenhum dado publicado é alterado.
