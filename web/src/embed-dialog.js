import { embedAddress, embedCode } from "./embed-options.js";

export function openEmbedDialog(box, chart, { el, month }) {
  const shown = chart.panel ? chart.period || "O da tela" : (chart.start ? "Desde " + month(chart.start) : "Todo o histórico") + (chart.end ? " até " + month(chart.end) : "");
  const choice = (id, label, options, value) => {
    const control = el("select", { id }, options.map(([key, text]) => el("option", { value: key }, text)));
    control.value = value;
    return [control, el("label", { for: id }, label, control)];
  };
  const [period, periodLabel] = choice("embed-period", "Período", [["screen", shown], ...[5, 10].filter(n => !chart.panel || chart.years > n).map(n => [String(n), `Últimos ${n} anos`])], "screen");
  const [theme, themeLabel] = choice("embed-theme", "Fundo", [["light", "Claro"], ["dark", "Escuro"]], chart.theme === "dark" ? "dark" : "light");
  const code = el("textarea", { id: "embed-code", readonly: true, spellcheck: "false", onclick: event => event.target.select() });
  const frame = el("iframe", { class: "embed-frame", title: "Prévia do gráfico incorporado" });
  const status = el("p", { class: "note", role: "status" }), update = el("p", { class: "note" });
  const copy = el("button", { type: "button", onclick: async () => {
    try { await navigator.clipboard.writeText(code.value); status.textContent = "Código copiado."; }
    catch { code.focus(); code.select(); status.textContent = "Selecione e copie o código."; }
  } }, "Copiar código");
  const dialog = el("dialog", { class: "export-dialog embed-dialog", "aria-label": "Incorporar gráfico" },
    el("header", {}, el("strong", {}, "Incorporar gráfico"), el("button", { type: "button", onclick: () => dialog.close() }, "Fechar")),
    el("div", { class: "embed-body" }, el("div", { class: "embed-options" }, periodLabel, themeLabel), frame,
      el("label", { for: "embed-code" }, "Código para colar no seu site", code), update),
    el("footer", {}, status, copy));
  function refresh() {
    const address = embedAddress({ ...chart, years: period.value === "screen" ? undefined : period.value, theme: theme.value });
    // Trocar só o que vem depois de # não recarrega a moldura.
    frame.src = "about:blank";
    frame.src = "./" + address;
    code.value = embedCode(new URL(address, location.href.split("#")[0]).href, chart.title);
    update.textContent = chart.fixed || chart.end && period.value === "screen"
      ? "O período escolhido termina antes do dado mais recente, então o gráfico não avança. Revisões da fonte ainda podem mudar os valores."
      : "O gráfico recebe os dados novos sozinho. Cole o código em um bloco de HTML do seu site.";
    status.textContent = "";
  }
  period.addEventListener("change", refresh);
  theme.addEventListener("change", refresh);
  dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => dialog.remove());
  box.append(dialog);
  refresh();
  dialog.showModal();
}
