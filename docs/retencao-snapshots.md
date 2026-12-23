# Retenção dos snapshots publicados

Esta política cobre as versões do catálogo principal publicadas em `data/processed/<snapshot_id>/`. A rotina de backup do Drive já tem retenção própria. Os arquivos independentes de inflação do IBGE, as respostas brutas de coleta e os artefatos temporários do Actions ficam fora deste plano.

## Ponto de partida

Na árvore do [commit ffa745c07c](https://github.com/lukasmonken/observatorio-credito-brasil/tree/ffa745c07cb8213192f7239788a93f3f84b62505), havia 53 diretórios de snapshot com manifesto. Seus 463 arquivos somavam 142.316.766 bytes (135,7 MiB), somando os tamanhos lógicos dos arquivos na árvore publicada. O tamanho de um clone depende também da compressão, dos objetos reutilizados e dos commits anteriores. Para repetir a medição, liste os arquivos com `git ls-tree -rl HEAD -- data/processed` e considere somente os arquivos dentro dos diretórios de versão.

## Onde e por quanto tempo guardar

| Finalidade | Local e retenção planejada |
| --- | --- |
| Servir o painel e permitir recuperação recente | Na árvore atual da `main`, manter o snapshot apontado por `latest.json`, seu antecessor publicado e todas as versões criadas nos últimos 30 dias. |
| Reproduzir uma publicação histórica | Guardar **cada snapshot publicado**, inclusive os sem alteração econômica, em arquivo histórico no Drive, por prazo indeterminado. Usar uma raiz dedicada, irmã da pasta de backup rotativo, com um pacote imutável por ID. Revisar anualmente custo, espaço e condições de armazenamento. Alterar o prazo exige decisão do responsável. |
| Recuperar a operação após falha | Manter a política existente do backup operacional no Drive. Ela preserva as cópias recentes por 30 dias e uma por mês nos últimos 12 meses, além das proteções descritas no [guia de backup](backup.md#retenção-aprovada). |

Remover diretórios reduz a árvore atual, mas os objetos anteriores continuam no histórico Git. Uma eventual migração de repositório ou reescrita de histórico constitui uma decisão separada, com impacto em clones, referências a commits e links já publicados.

## Rotina mensal

O fluxo **Arquivar coletas antigas** (`.github/workflows/update-archive.yml`) roda no dia 5 de cada mês, às 8h23 de Brasília, e também pode ser iniciado em Actions. As regras ficam em `scripts/archive_snapshots.py`.

1. Espera as coletas em andamento e usa a `main` mais recente.
2. Compacta cada coleta com mais de 30 dias em um ZIP próprio. A idade usa a data de criação registrada no manifesto. A coleta publicada, as duas mais novas e a pasta `current`, anterior aos identificadores atuais, sempre ficam.
3. Reúne os ZIPs em um só arquivo, `coletas.zip`, porque o Drive limita a quantidade de pedidos, e o envia a `Observatorio-Credito-Brasil-Historico/<execução>/` no Drive. Essa pasta fica fora do alcance da limpeza dos backups e a rotina nunca apaga nada nela.
4. Baixa tudo de volta, confere o SHA-256, compara cada byte com o original e restaura cada coleta em pasta nova, com a validação usada pelo site.
5. Retira as pastas conferidas por uma proposta que passa pelos mesmos testes e proteções das coletas.

Uma diferença em qualquer coleta interrompe a execução antes da primeira remoção. `data/archive/index.json` registra, para cada coleta retirada, o identificador, a data, a execução, o commit em que ainda estava na árvore, o tamanho e o SHA-256. O índice entra no backup do site.

### Primeira execução

Sem o índice, a rotina apenas envia, confere e informa o que sairia. A primeira retirada exige iniciar o fluxo com a opção **apply** marcada. Depois dela, o agendamento mensal passa a retirar as coletas sem intervenção.

Para interromper as retiradas, desative o fluxo em Actions. As coletas continuam no repositório.

## Recuperação e continuidade das revisões

Para reproduzir uma coleta, localize o ID em `data/archive/index.json`, baixe `coletas.zip` da pasta da execução no Drive, retire dele o `<ID>.zip` (na primeira execução, `51392390017-1`, os ZIPs estão soltos na pasta), confira o SHA-256 e extraia os arquivos em `data/processed/<ID>/` de uma cópia isolada do projeto. O commit do índice também contém os mesmos arquivos. Use o commit registrado para interpretar versões antigas de esquema. Compare o ID recuperado, a contagem de observações e os metadados com o índice. Para reativar uma versão em produção, prepare uma proposta separada e passe pelas verificações da `main`.

O snapshot ativo conserva os arquivos cumulativos `revision_history.csv` e `revision_history.json` quando previstos pelo esquema. A conferência deve preservar os IDs das comparações, sua ordem, os eventos, seus valores e as comparações sem eventos. A ausência desses arquivos em uma publicação anterior ao recurso é registrada como histórica. Consulte as [regras das revisões](revisoes.md).

Cada execução restaura e valida todas as coletas que arquiva. O resumo no Actions informa quantidade e tamanho.
