#!/usr/bin/env bash
# Called on main after staging the output of one collector.
set -euo pipefail
origin='Coleta automática'
closing='A publicação desta coleta não foi concluída. Uma nova coleta abrirá outra proposta.'
case "$1" in
  bacen) scope=('data/processed/'); title='Atualizar dados do Banco Central' ;;
  ibge) scope=('data/inflation/'); title='Atualizar inflação do IBGE' ;;
  regional) scope=('data/regional/'); title='Atualizar desocupação regional do IBGE' ;;
  treasury) scope=('data/treasury/' 'data/extensions/public_accounts.json'); title='Atualizar contas do Governo Central pelo Tesouro Nacional' ;;
  focus) scope=('data/focus/'); title='Atualizar expectativas do Focus para juro real ex-ante' ;;
  extensions) scope=('data/extensions/'); title='Atualizar crédito, imóveis e comércio exterior' ;;
  ifdata) scope=('data/ifdata/'); title='Atualizar indicadores de capital das instituições financeiras pelo IFData' ;;
  archive)
    scope=('data/archive/' 'data/processed/')
    title='Arquivar coletas antigas no Google Drive'
    origin='Coletas com mais de 30 dias, já conferidas no Google Drive.'
    closing='O arquivamento não foi concluído. As coletas continuam no repositório.' ;;
  # O conteúdo foi conferido por merge_dependencies.py. O título vem do segundo argumento.
  dependencies)
    scope=(requirements{,-dev,-http,-treasury,-update}.txt web/package.json web/package-lock.json)
    title=$2
    origin="Atualização automática de dependências, a partir da proposta $3 do Dependabot."
    closing='A atualização não foi concluída. A próxima execução tentará de novo.' ;;
  *) exit 2 ;;
esac
git diff --cached --quiet && exit 0
while IFS= read -r -d '' path; do
  allowed=false
  for item in "${scope[@]}"; do
    # Pastas terminam em barra e aceitam qualquer arquivo. Os demais são nomes exatos.
    if [[ "$path" == "$item" || ( "$item" == */ && "$path" == "$item"* ) ]]; then allowed=true; fi
  done
  [[ "$allowed" == true ]] || { echo "Arquivo fora da coleta" >&2; exit 1; }
done < <(git diff --cached --no-renames --name-only -z)
branch="coletas/$1-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
pr=""
merged=false
# Não deixa proposta nem branch sem dono. Só alcança o que esta execução criou:
# o nome da branch traz o número e a tentativa da execução.
# shellcheck disable=SC2329 # chamada pelo trap
cleanup() {
  local code=$? state
  trap - EXIT
  set +e
  if [[ "$merged" != true ]]; then
    if [[ -z "$pr" ]]; then
      # A criação pode ter falhado só na resposta.
      pr=$(gh pr list --head "$branch" --state open --json url,isCrossRepository \
        --jq 'map(select(.isCrossRepository | not))[0].url // empty')
    fi
    if [[ -n "$pr" ]]; then
      state=$(gh pr view "$pr" --json state --jq .state)
      if [[ "$state" != MERGED && "$state" != CLOSED ]]; then
        gh pr close "$pr" --comment "$closing" ||
          echo "Não foi possível fechar a proposta: $pr" >&2
      fi
    fi
  fi
  gh api --method DELETE "repos/$GITHUB_REPOSITORY/git/refs/heads/$branch" >/dev/null ||
    echo "Não foi possível apagar a branch $branch." >&2
  exit "$code"
}
git switch -c "$branch"
git commit -m "$title"
gh auth setup-git
trap cleanup EXIT
git push origin "HEAD:refs/heads/$branch"
pr=$(gh pr create --base main --head "$branch" --title "$title" --body "$origin $GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID.")
head=$(git rev-parse HEAD)
previous_head=""
# Use the PR checks on this candidate, including before branch protection is enabled.
for ((attempt=0; attempt<75; attempt++)); do
  if ! info=$(gh pr view "$pr" --json state,headRefOid,mergeStateStatus); then
    echo 'Não foi possível consultar a proposta. Tentando novamente.' >&2
    sleep 20
    continue
  fi
  reported_head=$(jq -r .headRefOid <<<"$info")
  if [[ "$reported_head" != "$head" ]]; then
    if [[ -n "$previous_head" && "$reported_head" == "$previous_head" ]]; then
      # GitHub may briefly return the previous head after our own push.
      sleep 20
      continue
    fi
    echo 'A proposta foi alterada fora desta coleta.' >&2
    exit 1
  fi
  previous_head=""
  case $(jq -r .state <<<"$info") in MERGED) merged=true; exit 0 ;; CLOSED) exit 1 ;; esac
  case $(jq -r .mergeStateStatus <<<"$info") in
    DIRTY) echo 'Conflito na coleta' >&2; exit 1 ;;
    BEHIND)
      git fetch origin main
      # If the source code or this collector's output changed, a fresh collection is needed.
      if ! git diff --quiet HEAD...origin/main -- . ':(exclude)data/processed/**' ':(exclude)data/inflation/**' ':(exclude)data/regional/**' ':(exclude)data/treasury/**' ':(exclude)data/focus/**' ':(exclude)data/ifdata/**' ':(exclude)data/extensions/**' ':(exclude)data/archive/**' ||
         ! git diff --quiet HEAD...origin/main -- "${scope[@]}"; then
        echo 'A base da coleta mudou; execute uma nova coleta.' >&2; exit 1
      fi
      git merge --no-edit origin/main
      git push origin "HEAD:refs/heads/$branch"
      previous_head=$head
      head=$(git rev-parse HEAD)
      continue ;;
  esac
  # gh returns 8 while checks are pending and 1 before checks are registered.
  checks=$(gh pr checks "$pr" --json workflow,name,state || true)
  if [[ -n "$checks" ]]; then
    expected=$(jq '[.[] | select((.workflow=="Verificar aplicação" and .name=="test") or (.workflow=="Publicar dashboard no GitHub Pages" and .name=="build"))]' <<<"$checks")
    if jq -e 'any(.[]; .state=="FAILURE" or .state=="CANCELLED" or .state=="TIMED_OUT")' <<<"$expected" >/dev/null; then
      echo "Verificação reprovada: $pr" >&2; exit 1
    fi
    if jq -e 'length==2 and all(.[]; .state=="SUCCESS")' <<<"$expected" >/dev/null; then
      if gh pr merge "$pr" --squash --match-head-commit "$head"; then
        # A leitura seguinte confirma a integração e tolera falhas transitórias da API.
        continue
      fi
    fi
  fi
  sleep 20
done
echo "Tempo de espera encerrado: $pr" >&2
exit 1
