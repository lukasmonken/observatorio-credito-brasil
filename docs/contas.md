# Minha área

A consulta ao Observatório é pública. Clique em **Entrar → Criar conta**, escolha um nome sem dados pessoais e uma senha com 12 caracteres ou mais. Guarde a chave de recuperação em um gerenciador de senhas. Não há envio de e-mail. Quem tiver a chave poderá redefinir a senha.

A sessão dura enquanto a página estiver aberta. Recarregar, fechar ou sair encerra a sessão naquele navegador. No menu **Minha área** você pode guardar os filtros da análise atual com um nome, reabrir uma análise, adicionar indicadores favoritos e salvar o tema e o formato CSV para os próximos acessos. Há espaço para até 50 análises e 100 favoritos. Ao abrir os filtros, os valores acompanham a coleta disponível naquele momento. Baixe o CSV ou o Excel se precisar preservar os valores atuais.

Para trocar uma chave perdida com a sessão ativa, escolha **Substituir chave de recuperação** e reconfirme a senha. Para redefinir a senha, use **Esqueci a senha** com a chave atual. Guarde a nova chave exibida. A anterior perde a validade. Se perder a senha e a chave ao mesmo tempo, o site não terá como confirmar sua identidade.

## Indicadores favoritos

Em **Minha área**, escolha um indicador e clique em **Adicionar**. Cada página mostra até seis favoritos, com os mais recentes primeiro. Clique no nome para abrir a série no Explorador. O botão × remove apenas aquele favorito. As análises salvas continuam disponíveis separadamente.

Cada cartão usa a última observação original disponível e identifica a referência. Por exemplo, o IPCA original é mensal. Os cartões de taxas mostram mudanças em pontos percentuais. Os saldos que podem mudar de sinal mostram diferenças na unidade original. O trimestre móvel da PNAD é comparado com o mesmo intervalo um ano antes. O índice trimestral do PIB ajustado usa o trimestre anterior. Os índices sem ajuste usam a comparação interanual.

Uma referência anterior ausente ou uma mudança contábil entre os dois pontos impede a comparação. Os valores são lidos do catálogo público já carregado no navegador. A conta guarda apenas os códigos dos favoritos e as preferências e análises que você salvou.

## Operação

O [Supabase Auth](https://supabase.com/docs/guides/auth/passwords) gerencia as senhas e sessões. Cada usuário recebe um identificador interno no domínio reservado `.invalid`. O formulário envia o nome e a senha ao serviço para cadastro e autenticação. O cliente mantém a sessão em memória e usa a chave publicável. Cada conta possui uma linha em `workspace` com política de [acesso pelo proprietário](https://supabase.com/docs/guides/database/postgres/row-level-security). O servidor rejeita conflitos de edição por versão. O navegador valida os links salvos e reabre apenas rotas internas reconhecidas.

A [função conta](../supabase/functions/conta/index.ts) trata cadastro, recuperação e reemissão de chave. Apenas a função usa a credencial administrativa fornecida pelo ambiente do Supabase. A chave de recuperação tem 24 bytes aleatórios. O banco armazena o SHA-256 e a troca é condicional para impedir dois usos. As tabelas auxiliares ficam bloqueadas para visitantes e usuários autenticados. Há limites gerais de 40 tentativas de cadastro e 80 de recuperação ou reemissão por hora. Se houver uso abusivo, revise esses tetos e os limites do Auth no painel do serviço.

A publicação do GitHub Pages funciona independentemente da área pessoal. O código do cliente é carregado ao clicar em **Entrar**. A conexão com o Supabase é necessária para acessar dados privados. Se o projeto estiver pausado, retome-o no painel do Supabase. O [backup público](backup.md) exclui os registros privados.

Para recriar a infraestrutura em um projeto vazio, aplique [account.sql](../supabase/account.sql), publique a função `conta` e confirme a origem CORS do site. O cadastro e a recuperação ocorrem antes do login, por isso a validação de sessão para reemissão ocorre dentro da função. Em uma migração de projeto, atualize a URL do projeto em `web/src/account-server.js` e a chave publicável em `web/src/account.js` e transfira os registros privados em ambiente protegido. Nunca inclua a credencial administrativa em arquivos públicos.

O teste de interface usa respostas simuladas, sem criar contas em cada publicação. Para mudanças no servidor, valide em contas temporárias separadas a leitura, a gravação, a renovação de chave e a recuperação. Remova apenas as contas de teste ao terminar.
