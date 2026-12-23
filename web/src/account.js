import { createClient } from "@supabase/supabase-js";
import { accountServer } from "./account-server.js";
import { readShare, shareHash } from "./share.js";
import { favoriteName, favoriteReading } from "./favorites.js";
import "./favorites.css";

// Apenas a chave publicável. O servidor verifica a sessão e a propriedade de cada linha.
const publishable = "sb_publishable_Loga4euKkgipFX1VmDsSOg_m3N4h0kU";
const client = createClient(accountServer, publishable, {
  auth: { persistSession: false, detectSessionInUrl: false, autoRefreshToken: true },
});
const empty = () => ({ version: 0, theme: "auto", csv_profile: "excel", favorites: [], analyses: [] });
const domain = "@conta.observatorio.invalid";
const maxAnalyses = 50;
const maxFavorites = 100;
const cardsPerPage = 6;

function internalLink(hash) {
  if (typeof hash !== "string" || !hash.startsWith("#") || hash.length > 16000) return null;
  const { page, state } = readShare(hash);
  return shareHash(page, state) === hash ? hash : null;
}

export function setupAccount({ el, note, button, context, apply }) {
  const dialog = el("dialog", { class: "account", "aria-labelledby": "account-title" });
  const title = el("h2", { id: "account-title", tabindex: "-1" });
  const pane = el("div"), status = el("p", { role: "status" });
  const action = (label, fn, cls = "") => el("button", { type: "button", class: cls, onclick: () => { if (!busy) fn(); } }, label);
  const close = action("Fechar", () => { if (!busy) dialog.close(); });
  const identity = el("div", { class: "account-identity" });
  dialog.append(el("div", { class: "account-row" }, title, identity, close), status, pane);
  document.body.append(dialog);
  let user, workspace = empty(), busy = false, loaded = false, showingKey = false;
  const reset = () => {
    user = null;
    loaded = false;
    workspace = empty();
    button.textContent = "Entrar";
    apply(null);
  };
  function display(heading, ...nodes) {
    title.textContent = heading;
    identity.replaceChildren();
    pane.replaceChildren(...nodes.flat(Infinity).filter(node => node != null));
    status.textContent = "";
    title.focus();
  }
  async function run(fn) {
    if (busy) return;
    busy = true;
    close.disabled = true;
    dialog.setAttribute("aria-busy", "true");
    status.textContent = "Aguarde…";
    try { await fn(); }
    catch (err) {
      status.textContent = err instanceof InputError ? err.message
        : "Não foi possível concluir. Verifique sua conexão e tente novamente.";
    } finally { close.disabled = showingKey; busy = false; dialog.removeAttribute("aria-busy"); }
  }
  class InputError extends Error {}
  dialog.addEventListener("cancel", event => { if (busy || showingKey) event.preventDefault(); });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    identity.replaceChildren();
    pane.replaceChildren();
    status.textContent = "";
  });
  const field = (name, label, attrs) => el("label", {}, label,
    el("input", { name, required: true, ...attrs }));
  function showKey(heading, login, key, next) {
    showingKey = true;
    display(heading, el("p", {}, "Usuário ", el("strong", {}, login)),
      note("Guarde esta chave em um gerenciador de senhas. Ela só aparece agora e permite redefinir sua senha. Não a compartilhe."),
      el("label", {}, "Nova chave de recuperação", el("input", { value: key, readonly: true,
        onclick: e => e.target.select(), autocomplete: "off" })),
      action(user ? "Guardei a chave" : "Guardei a chave · Entrar", () => {
        showingKey = false;
        close.disabled = false;
        next();
      }, "account-primary"));
  }
  function auth(mode = "login") {
    const create = mode === "create", recover = mode === "recover";
    const label = create ? "Criar conta" : recover ? "Redefinir senha" : "Entrar";
    const form = el("form", { method: "dialog" },
      recover ? field("key", "Chave de recuperação", { autocomplete: "off", maxlength: 64 })
        : field("login", "Usuário", { autocomplete: "username", maxlength: 30, autocapitalize: "none" }),
      create ? note("Use de 4 a 30 letras sem acento, números ou _. Comece com uma letra. Evite dados pessoais.") : null,
      field("password", recover ? "Nova senha" : "Senha", {
        type: "password", autocomplete: mode === "login" ? "current-password" : "new-password",
        minlength: 12, maxlength: 72,
      }),
      mode !== "login" ? note("Use pelo menos 12 caracteres. Guarde a chave que será exibida para recuperar a conta sem e-mail.") : null,
      el("button", { type: "submit", class: "account-primary" }, label));
    form.addEventListener("submit", e => {
      e.preventDefault();
      run(async () => {
        const fields = new FormData(form);
        const login = String(fields.get("login") || "").trim().toLowerCase();
        const password = String(fields.get("password"));
        if (!recover && !/^[a-z][a-z0-9_]{3,29}$/.test(login))
          throw new InputError("Confira o usuário. Use de 4 a 30 letras, números ou _.");
        if (new TextEncoder().encode(password).length > 72)
          throw new InputError("Senha longa demais. Use até 72 bytes.");
        if (mode === "login") {
          const result = await client.auth.signInWithPassword({ email: login + domain, password });
          if (result.error) throw new InputError("Confira o usuário e a senha ou tente novamente mais tarde.");
          user = result.data.user;
          button.textContent = "Minha área";
          return load();
        }
        const key = String(fields.get("key") || "").trim().toLowerCase().replace(/[\s-]/g, "");
        if (recover && !/^[a-f0-9]{48}$/.test(key))
          throw new InputError("Confira a chave de recuperação.");
        const { data, error } = await client.functions.invoke("conta", { body: { action: mode, login, password, key } });
        if (error && ![400, 429].includes(error.context?.status))
          throw new InputError("Falha de comunicação. Se a operação foi concluída, entre com a nova senha e gere outra chave.");
        if (error || !data?.key) throw new InputError(error?.context?.status === 429
          ? "Limite temporário atingido. Tente novamente na próxima hora."
          : recover ? "Confira a chave e a nova senha. Cada chave só pode ser usada uma vez."
            : "Não foi possível criar a conta. Tente outro usuário ou aguarde alguns minutos.");
        showKey(create ? "Conta criada" : "Senha redefinida", data.login || login, data.key, () => auth());
      });
    });
    display(label, form, el("div", { class: "account-actions" },
      mode !== "login" ? action("Voltar ao login", () => auth()) : [
        action("Criar conta", () => auth("create")), action("Esqueci a senha", () => auth("recover")),
      ]), note("A consulta aos dados é pública. A sessão pessoal dura até sair, fechar ou recarregar a página."));
  }
  async function load() {
    loaded = false;
    display("Minha área", action("Tentar novamente", () => run(load)), action("Sair", logout));
    status.textContent = "Carregando…";
    const owner = user.id;
    const { data, error } = await client.from("workspace").select().eq("owner", owner).maybeSingle();
    if (owner !== user?.id) return;
    if (error) throw error;
    workspace = data || empty();
    loaded = true;
    apply(workspace);
    home();
  }
  function logout() {
    run(async () => {
      try {
        const { error } = await client.auth.signOut({ scope: "local" });
        if (error) throw error;
        dialog.close();
      } catch {
        // A sessão fica apenas em memória. Descartar até o cliente se a rede cair.
        location.reload();
      }
    });
  }
  async function save(changes) {
    const { version } = workspace;
    const owner = user.id;
    const table = client.from("workspace");
    const query = version
      ? table.update({ ...changes, version: version + 1 }).eq("owner", user.id).eq("version", version)
      : table.insert({ ...changes, owner: user.id });
    const result = await query.select().maybeSingle();
    if (owner !== user?.id) return;
    if (result.error?.code === "23505" || (!result.error && !result.data)) {
      await load();
      throw new InputError("A conta mudou em outra sessão. Confira os dados e repita a alteração.");
    }
    if (result.error?.code === "23514") throw new InputError("A conta atingiu o limite de armazenamento. Remova uma análise.");
    if (result.error) throw result.error;
    workspace = result.data;
    home();
    status.textContent = "Alteração salva.";
  }
  function renew() {
    const password = field("password", "Senha atual", { type: "password", autocomplete: "current-password" });
    display("Substituir chave", note("A chave antiga deixará de funcionar."), password,
      action("Gerar nova chave", () => run(async () => {
        const owner = user.id;
        const { data, error } = await client.functions.invoke("conta", { body: {
          action: "renew", password: password.querySelector("input").value,
        } });
        if (user?.id !== owner) return;
        if (error || !data?.key) throw new InputError("Confira a senha e tente novamente mais tarde.");
        showKey("Chave substituída", user.email.split("@")[0], data.key, home);
      })), action("Cancelar", home));
  }
  function dashboard(catalog, series) {
    const { favorites } = workspace;
    const specs = new Map(catalog.map(s => [s.code, s]));
    const choices = catalog.filter(s => !favorites.includes(s.code))
      .sort((a, b) => favoriteName(a).localeCompare(favoriteName(b), "pt-BR"));
    const favorite = el("select", { "aria-label": "Indicador favorito" },
      choices.map(s => el("option", { value: s.code }, favoriteName(s))));
    const heading = el("h3", { id: "favorites-title", tabindex: "-1" }, "Indicadores favoritos");
    const panel = el("section", { class: "favorites-panel", "aria-labelledby": heading.id }, heading,
      choices.length && favorites.length < maxFavorites ? el("div", { class: "account-row" }, favorite,
        action("Adicionar", () => run(() => save({ favorites: [Number(favorite.value), ...favorites] })), "account-primary")) : null);
    if (!favorites.length) {
      panel.append(note("Adicione indicadores para acompanhar os últimos valores e suas variações aqui."));
      return panel;
    }
    function card(code) {
      const spec = specs.get(code);
      const label = spec ? favoriteName(spec) : "Série " + code;
      const reading = favoriteReading(spec, series.get(code));
      const id = "favorite-" + code;
      const remove = action("×", () => run(() => save({ favorites: favorites.filter(x => x !== code) })),
        "favorite-remove");
      remove.title = "Remover dos favoritos · " + label;
      remove.setAttribute("aria-label", remove.title);
      return el("article", { class: "favorite-card", "aria-labelledby": id },
        el("h4", { id }, spec ? el("a", {
          href: shareHash("explorer", { "explorer-code": String(code), "explorer-metric": "original" }),
          title: "Abrir no Explorador · " + label, onclick: () => dialog.close(),
        }, label) : label), remove,
        reading ? [
          el("small", {}, reading.period),
          el("strong", { class: "favorite-value" }, reading.value),
          reading.change ? el("small", { class: "favorite-change " + reading.tone },
            el("span", { class: "trend-value" }, reading.change), " ante " + reading.baseline)
            : el("small", {}, "Sem comparação disponível"),
        ] : el("small", {}, "Indicador indisponível"));
    }
    const grid = el("div", { class: "favorite-grid" });
    const pager = el("div", { class: "account-row" });
    function show(start) {
      const end = Math.min(start + cardsPerPage, favorites.length);
      grid.replaceChildren(...favorites.slice(start, end).map(card));
      if (favorites.length <= cardsPerPage) return;
      const previous = action("Anterior", () => show(start - cardsPerPage));
      const next = action("Próxima", () => show(end));
      previous.disabled = start === 0;
      next.disabled = end === favorites.length;
      pager.replaceChildren(previous, el("small", { "aria-live": "polite" },
        (start + 1) + "–" + end + " de " + favorites.length), next);
      heading.focus();
    }
    show(0);
    panel.append(grid);
    if (favorites.length > cardsPerPage) panel.append(pager);
    return panel;
  }
  function home() {
    const { catalog, series, hash, pageTitle, profile, theme, snapshot } = context();
    const { analyses } = workspace;
    const name = el("input", { "aria-label": "Nome da análise", maxlength: 80, value: pageTitle });
    const row = (label, target, remove) => el("div", { class: "account-row" },
      target ? el("a", { href: target, onclick: () => dialog.close() }, label) : el("span", {}, label),
      action("Remover", () => run(remove)));
    const saved = el("section", {},
      el("h3", {}, "Análises salvas"),
      note("Guarde os filtros da página atual. Ao reabrir, os valores acompanham a coleta mais recente."),
      el("div", { class: "account-row" }, name, action("Salvar análise", () => run(async () => {
        const label = name.value.trim();
        if (!label || !internalLink(hash)) throw new InputError("Confira o nome e os filtros desta análise.");
        if (analyses.length >= maxAnalyses) throw new InputError("Remova uma análise antes de salvar outra.");
        if (analyses.some(a => a?.hash === hash)) throw new InputError("Estes filtros já estão salvos.");
        await save({ analyses: [{ name: label, hash, snapshot }, ...analyses] });
      }), "account-primary")),
      analyses.map((a, i) => row(String(a?.name || "Análise"), internalLink(a?.hash),
        () => save({ analyses: analyses.filter((_, j) => i !== j) }))));
    const settings = el("section", {},
      el("h3", {}, "Preferências"),
      note("Tema " + (theme === "dark" ? "escuro" : "claro") + " · CSV " + (profile === "excel" ? "para Excel" : "para análise")),
      action("Usar estas preferências ao entrar", () => run(() => save({ theme, csv_profile: profile }))),
      el("h3", {}, "Recuperação de senha"), action("Substituir chave de recuperação", renew));
    display("Minha área", dashboard(catalog, series), el("div", { class: "account-tools" }, saved, settings));
    identity.append(el("small", {}, user.email.split("@")[0]), action("Sair", logout));
  }
  client.auth.onAuthStateChange(event => {
    if (event === "SIGNED_OUT" && user) { showingKey = false; close.disabled = false; reset(); if (dialog.open) auth(); }
  });
  return () => {
    dialog.showModal();
    if (!user) auth();
    else if (!loaded) run(load);
    else home();
  };
}
