# Recuperação do Observatório

O backup padrão reúne o código público e os dados da mesma revisão Git, inclusive o histórico de revisões, Focus, IFData, inflação, trabalho regional, Tesouro, imóveis, crédito livre, Comex Stat e monitoramento. O inventário `backup.json` identifica o commit, a coleta e o SHA-256 de cada arquivo. Entram apenas caminhos autorizados do commit. Alterações ainda sem commit, segredos do ambiente, histórico Git, bancos privados, dependências instaladas e outros snapshots ficam fora.

Use um nome novo fora do repositório. O comando local não envia arquivos pela rede.

```sh
python scripts/backup_data.py --output /caminho/externo/observatorio.zip
git rev-parse HEAD
```

O ZIP também inclui o esquema e a função da [área pessoal](contas.md). O banco de usuários, favoritos, sessões e chaves privadas fica fora do backup do site público. Recuperar o site a partir do ZIP preserva o acesso ao projeto Supabase existente. A perda do banco do Supabase exigiria uma restauração própria do serviço.

Guarde o SHA-256 exibido e o commit em local confiável e independente. A opção `--snapshot-only` gera o ZIP legado apenas com os dados centrais. Os ZIPs antigos continuam recuperáveis, com os [limites da auditoria de 18/12](auditoria-2026-12-18.md#recuperação-do-site).

## Automação no Google Drive

O workflow `backup-data.yml` executa depois de uma coleta bem-sucedida na `main`,
ou manualmente em Actions. Ele lê a versão publicada mais recente da `main`,
valida o snapshot, exporta ZIP, SHA256 e commit de origem, envia para o Drive e
confere os bytes remotos. Uma publicação posterior pode ser incluída caso tenha
ocorrido antes do checkout; o commit registrado identifica exatamente a cópia.
Falhas no backup não impedem a atualização do painel, mas deixam este workflow
com status de falha. As notificações dependem da configuração da conta GitHub.

### Autorização inicial necessária

1. Instale o [rclone](https://rclone.org/install/) no seu computador.
2. Execute `rclone config` e crie um remote chamado **backup**, tipo Google Drive.
   Prefira o escopo `drive.file` (arquivos criados pelo aplicativo). Autorize no
   navegador a conta que deve receber os backups. Não use uma conta de serviço
   para um Drive pessoal. O rclone orienta a configuração OAuth.
3. Execute `rclone config file` para localizar o arquivo. Copie **somente a seção
   `[backup]`** para o secret `BACKUP_RCLONE_CONFIG` em GitHub → Settings → Secrets
   and variables → Actions. Não publique o token em código, logs ou chat.
   Esta configuração deve estar sem criptografia no secret; o arquivo temporário
   do runner recebe permissão privada e é removido ao terminar o envio.
4. Execute **Backup dos dados no Google Drive → Run workflow** e confirme sucesso
   na etapa de envio e verificação. Só então considere a automação operacional.

Destino: `Observatorio-Credito-Brasil/<run_id>-<tentativa>/` no Drive autorizado.
Cada execução cria um diretório distinto. Só a rotina agendada aplica a política de retenção após todos os testes. Execuções manuais e por alteração de código apenas simulam a retenção.
Há também um artefato auxiliar no GitHub por sete dias; ele não substitui o Drive.
Revogar o acesso OAuth, esgotar a quota ou perder autorização causa falha explícita.
Se usar um cliente OAuth próprio em modo de teste, verifique a expiração da
credencial: ela pode exigir nova autorização. A conexão do Drive no ChatGPT
não fornece a credencial do runner.

Referências: https://rclone.org/drive/ e https://rclone.org/commands/rclone_check/.

A retenção das versões publicadas na branch e o arquivo histórico de longo prazo estão no [plano de retenção dos snapshots](retencao-snapshots.md).

## Retenção aprovada

Depois de um novo backup conferido, a rotina preserva todas as cópias dos últimos
30 dias (janela de 720 horas) e a mais recente de cada um dos últimos 12 meses
civis, incluindo o mês corrente, no horário de Brasília. A cópia atual e a mais
recente são sempre preservadas. Meses sem cópias não são preenchidos artificialmente.
A idade é a data de modificação do ZIP criado pelo workflow, não a referência
econômica das séries. Cada ZIP contém todo o histórico acumulado de revisões.

A limpeza é restrita à pasta Observatorio-Credito-Brasil e a subpastas no padrão
run_id-tentativa com exatamente os três arquivos conhecidos. Cópias incompletas,
nomes duplicados, datas inválidas, futuras ou arquivos desconhecidos são ignorados.
Uma nova conferência do backup atual é obrigatória antes de planejar a limpeza.
O plano é salvo antes da exclusão e as pastas são relidas para detectar mudanças.
Os arquivos elegíveis são enviados à lixeira do Drive, nunca apagados definitivamente
pela rotina. Ela não esvazia a lixeira; a liberação de espaço depende do Drive.
Se uma exclusão falhar no meio, o relatório registra os arquivos já removidos;
restos incompletos ficam preservados para revisão manual.

O relatório report.json acompanha o artefato auxiliar do workflow por sete dias.
Para simular, execute scripts/retain_backups.py com --config, --current,
--verified-local e --report, sem --apply. A simulação também exige uma cópia
atual conferida e não altera o Drive.

## Recuperação isolada e teste automático

O job baixa os três arquivos do Drive, compara o commit e o checksum com os originais da execução e restaura o ZIP em pasta nova. A partir da cópia restaurada, gera os arquivos públicos, confere a paridade, compila o site e navega pelas 17 páginas no Chromium sem consultar fontes externas. O ensaio cobre as bases complementares, o histórico e a exportação Parquet. Os relatórios ficam em `recovery-report/result.json` e `recovery-report/pages.json`. Qualquer falha impede a limpeza de cópias anteriores.

Baixe o ZIP, `SHA256SUMS` e `source-commit.txt`. Confira o SHA-256 e o commit com a referência confiável. Se perdeu o repositório, só depois dessa conferência extraia uma cópia auxiliar do ZIP em pasta vazia para obter os scripts e instalar suas dependências. Use a versão dos scripts do próprio backup para reproduzir a validação daquela revisão.

```sh
python -m pip install -r requirements-update.txt
python scripts/restore_backup.py /caminho/credito-RUN-TENTATIVA.zip \
  --destination /caminho/recuperacao-nova --sha256 CHECKSUM_DE_64_CARACTERES \
  --expected-commit COMMIT_DE_40_CARACTERES \
  --report /caminho/relatorio-recuperacao.json
cd /caminho/recuperacao-nova
python scripts/build_pages_data.py
python web/tests/parity.py
cd web
npm ci --ignore-scripts
npm test
npm run build
./node_modules/.bin/playwright install chromium
npm run bulletin
./node_modules/.bin/playwright test --config recovery/playwright.config.mjs
```

O destino precisa ser inédito. O restaurador rejeita caminhos externos, links simbólicos, nomes repetidos, arquivos fora da lista permitida ZIPs acima de 256 MiB compactados ou descompactados e cópias com mais de 2.048 arquivos. Até dezembro de 2026, esse limite era de 512: uma cópia com mais arquivos precisa do restaurador novo, que vem dentro dela. O hash atesta integridade. A autenticidade depende de obter o hash por uma via confiável. A instalação requer acesso aos repositórios de pacotes. Cópias feitas até dezembro de 2026 incluem o painel local em Streamlit, já aposentado. O restaurador continua aceitando esses arquivos. Para recuperar o formato legado, omita `--expected-commit` e use apenas a etapa de restauração com o código compatível. Nada aqui substitui automaticamente o site em produção, suas configurações ou credenciais.

## Novas tentativas em falhas temporárias

O envio, a conferência e o download para recuperação usam `scripts/retry_backup.py`.
Cada comando tem até três tentativas, incluindo a inicial, com espera de 30 e 60
segundos acrescida de 0–10 segundos aleatórios. O processo é reiniciado também
quando a criação da conexão remota falha antes das tentativas internas do rclone.
Cada tentativa dura no máximo 120 segundos; cada comando, no máximo 470 segundos
mais o pequeno custo de inicialização. O job completo tem limite de 35 minutos.
O rclone usa uma tentativa de alto nível e duas de baixo nível para evitar
multiplicar tentativas inadvertidamente.

São repetidos limites temporários de requisições (429 ou motivos específicos de
quota por minuto, inclusive 403), erros de servidor 500/502/503/504, falhas de
conexão reconhecidas e timeout. Um 403 genérico não é considerado transitório.
Erros conhecidos de autenticação, armazenamento, configuração ou integridade
interrompem o comando; erros desconhecidos também não são repetidos automaticamente.
Os logs registram operação, tentativa, categoria da falha e espera, sem imprimir
respostas OAuth ou o conteúdo da configuração. Revogação de acesso exige corrigir
a autorização; espaço esgotado exige intervenção no armazenamento.

As tentativas reutilizam o mesmo ZIP e diretório remoto da execução. O envio
mantém `--immutable`, e o sucesso só é aceito após conferência remota, SHA256 e
teste de recuperação. Se as tentativas esgotarem, o workflow falha e não inicia
a retenção. A limpeza e os testes de integridade não recebem esse novo mecanismo
de repetição: as proteções de retenção continuam valendo, inclusive em falhas
parciais. O mecanismo não reexecuta todo o workflow nem cria agendamentos extras.

Se o workflow terminar com falha, o [vigia da operação](monitoramento.md#resumo-para-o-responsável)
solicita um novo backup depois de uma hora, com até três disparos em 24 horas.
Isso costuma bastar para o limite temporário do Drive. Um novo disparo cria outra
pasta, com ZIP próprio, e apenas simula a retenção. Sem nenhum backup completo há
mais de 72 horas, o vigia abre um aviso. Autorização vencida e falta de espaço
continuam dependendo do responsável.

Referências: [erros do Google Drive](https://developers.google.com/workspace/drive/api/guides/handle-errors)
e [tentativas do rclone](https://rclone.org/docs/#retries-int).

## Monitoramento independente do backup

O workflow **Monitorar backups no Google Drive** executa após cada backup e a cada
seis horas: 22h23, 04h23, 10h23 e 16h23 no horário de Brasília. Também permite
execução manual. Ele consulta os jobs das últimas 20 execuções do backup na
`main`, incluindo o número da tentativa em reexecuções manuais. O resumo mostra:

- Última tentativa efetiva, início, término, duração e link da execução.
- Último sucesso completo identificado na janela consultada.
- Falha, cancelamento, ausência de execução ou backup pulado por condição do job.
- Ausência de sucesso validado por mais de 36 horas e execução pendente por mais
  de uma hora. Uma execução em andamento não oculta um sucesso antigo.

O monitor exige o sucesso do job e da etapa **Enviar e verificar cópia externa**,
seguida das etapas de recuperação, teste das páginas e retenção. Um workflow
com job pulado não comprova backup e não atualiza o último sucesso. Se ocorrer
falha após a gravação no Drive, o monitor sinaliza conservadoramente a falha do
processo completo; isso não significa necessariamente que a cópia remota inexista.
Não encontrar sucesso na janela de 20 execuções gera alerta, sem inventar uma
data. Renomear a etapa de verificação exige atualizar `VERIFICATION_STEP` no
monitor e seus testes.

Abra **Actions → Monitorar backups no Google Drive → execução → Summary** para
ver o estado. O arquivo `status.json` fica no artefato `backup-monitor-*` por 30
dias, tanto no sucesso quanto na falha da consulta. Problemas na API ou metadados
inválidos produzem estado desconhecido e falha do monitor, nunca sucesso silencioso.
O agendamento permite detectar ausência do workflow de backup mesmo sem evento
novo, com a defasagem da próxima verificação e eventuais atrasos do GitHub Actions.

O monitor usa apenas o token temporário do GitHub com `actions: read` e
`contents: read`. Não precisa de novo secret nem acessa credenciais ou arquivos
do Drive. Não escreve na base de dados e não repete operações de backup/limpeza.
A evidência é a execução registrada; não substitui uma nova leitura do Drive e
não detecta uma cópia apagada manualmente depois da validação.

Alertas aparecem como falha e anotação no GitHub Actions. A entrega por e-mail
ou aplicativo depende das preferências de notificações da conta; nenhum canal
externo adicional é configurado. O monitor depende do próprio GitHub Actions,
portanto não é um monitor externo para uma indisponibilidade total do GitHub.
