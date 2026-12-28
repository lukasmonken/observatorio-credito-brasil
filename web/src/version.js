// Cada publicação troca os arquivos do site. Uma página aberta antes dela pede arquivos que não existem mais.
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
// O index cita o arquivo do código e o da base. As coletas diárias trocam só o segundo.
export function edition(html) {
  const code = html.match(/assets\/app-[^"]+\.js/)?.[0], data = html.match(/data-[a-f0-9]{16}\.json/)?.[0];
  return code && data ? { code, data } : null;
}

// Lida na abertura, porque o painel troca o conteúdo inicial da página.
const opened = globalThis.document && edition(document.documentElement.innerHTML);

// Devolve a edição publicada quando ela difere da aberta. Sem resposta, considera que não mudou.
export async function outdated({ data = false } = {}) {
  try {
    const response = await fetch("./", { cache: "no-store" });
    const next = response.ok && edition(await response.text());
    return next && (next.code !== opened.code || (data && next.data !== opened.data)) ? next.code + " " + next.data : false;
  } catch { return false; }
}

// Recarrega na mesma tela e com os mesmos filtros, que ficam no endereço. Uma vez por versão, para nunca repetir sem fim.
export function reloadTo(next) {
  try {
    if (sessionStorage.getItem("observatorio-version") === next) return false;
    sessionStorage.setItem("observatorio-version", next);
  } catch { return false; }
  location.reload();
  return true;
}

// Tenta de novo quando a rede falha. Se o site mudou de versão, recarrega a página e a promessa fica pendente.
export async function resilient(action, pauses = [600, 2000]) {
  for (let i = 0; ; i++) {
    try { return await action(); } catch (error) {
      const next = await outdated({ data: true });
      if (next && reloadTo(next)) return new Promise(() => {});
      if (next || i >= pauses.length) throw error;
      await wait(pauses[i]);
    }
  }
}
