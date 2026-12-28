// Calendário de meses, trimestres e anos no lugar das listas de datas.
// O `select` continua na página, invisível, e guarda o valor escolhido.
const short = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const columns = 3;

// Lê ano e posição de cada opção. Retorna null quando a lista não é de datas.
export function readDates(options) {
  const items = options.map(([value, text]) => {
    value = String(value);
    text = String(text);
    const quarter = /^([1-4])º tri/.exec(text), date = /^(\d{4})-(\d{2})-\d{2}$/.exec(value), range = /^(\d{2})\/\d{4}–(\d{2})\/\d{4}$/.exec(text);
    if (quarter && /^\d{4}/.test(value)) return { kind: "quarter", value, text, year: value.slice(0, 4), slot: quarter[1] - 1 };
    if (date) return { kind: "month", value, text, year: date[1], slot: date[2] - 1,
      label: range ? short[range[1] - 1] + "–" + short[range[2] - 1] : short[date[2] - 1] };
    if (/^(19|20)\d{2}$/.test(value)) return { kind: "year", value, text, year: value, slot: 0 };
    return null;
  });
  const kind = items[0]?.kind;
  if (!kind || items.some(item => item?.kind !== kind) || new Set(items.map(i => i.year + "-" + i.slot)).size !== items.length) return null;
  return { kind, items, years: [...new Set(items.map(i => i.year))].sort() };
}

let close = () => {};
globalThis.addEventListener?.("hashchange", () => close());
globalThis.addEventListener?.("resize", () => close());

export function monthPicker({ input, label, options, el, announce }) {
  const dates = options.length > 1 ? readDates(options.map(o => Array.isArray(o) ? o : [o, o])) : null;
  if (!dates) return null;
  const { kind, items, years } = dates;
  const current = () => items.find(i => i.value === input.value) || items[0];
  const button = el("button", { type: "button", id: input.id + "-button", class: "month-button",
    "aria-haspopup": "dialog", "aria-expanded": "false", "aria-label": label + ": " + current().text }, current().text);

  function open() {
    close();
    let year = current().year, choosingYear = kind === "year";
    const popup = el("div", { class: "month-popup", role: "dialog", "aria-label": label });
    const outside = event => { if (!popup.contains(event.target) && !button.contains(event.target)) close(); };
    close = () => {
      close = () => {};
      document.removeEventListener("pointerdown", outside);
      popup.remove();
      button.setAttribute("aria-expanded", "false");
    };
    const pick = item => {
      close();
      button.focus({ preventScroll: true });
      if (item.value === input.value) return;
      input.value = item.value;
      input.dispatchEvent(new Event("change"));
      announce("Dados atualizados. " + label + " · " + item.text);
    };
    const cell = (text, name, pressed, onclick) => el("button", { type: "button", class: "month-cell", "aria-label": name,
      "aria-pressed": String(pressed), disabled: !onclick, onclick }, text);
    // Rola só o quadro. `scrollIntoView` moveria também a página, até o fim dela quando o quadro ainda não tem lugar.
    function reveal() {
      const grid = popup.querySelector(".month-grid"), cell = document.activeElement;
      if (!grid.contains(cell)) return;
      const box = grid.getBoundingClientRect(), item = cell.getBoundingClientRect();
      if (item.top < box.top) grid.scrollTop -= box.top - item.top;
      else if (item.bottom > box.bottom) grid.scrollTop += item.bottom - box.bottom;
    }
    // `target` diz onde deixar o foco depois de redesenhar: a escolha atual, o início, o fim ou um botão do topo.
    function draw(target = "current") {
      const position = years.indexOf(year);
      const step = (by, text, id) => el("button", { type: "button", class: "month-step", "data-step": id, "aria-label": text,
        disabled: !years[position + by], onclick: () => { year = years[position + by]; draw(id); } }, by < 0 ? "‹" : "›");
      const cells = choosingYear
        ? years.map(y => cell(y, y, y === current().year, kind === "year" ? () => pick(items.find(i => i.year === y))
          : () => { year = y; choosingYear = false; draw(); }))
        : Array.from({ length: kind === "quarter" ? 4 : 12 }, (_, slot) => {
          const item = items.find(i => i.year === year && i.slot === slot);
          return cell(kind === "quarter" ? slot + 1 + "º tri" : item?.label || short[slot], item?.text || "Sem dados", item && item.value === input.value, item && (() => pick(item)));
        });
      popup.replaceChildren(...(kind === "year" ? [] : [el("div", { class: "month-head" },
        choosingYear ? null : step(-1, "Ano anterior", "back"),
        el("button", { type: "button", class: "month-year", "aria-expanded": String(choosingYear), "aria-label": choosingYear ? "Voltar aos meses de " + year : "Escolher outro ano, atual " + year,
          onclick: () => { choosingYear = !choosingYear; draw(); } }, choosingYear ? "Escolha o ano" : year),
        choosingYear ? null : step(1, "Próximo ano", "next"))]),
      el("div", { class: "month-grid" + (kind === "quarter" && !choosingYear ? " quarters" : "") }, cells));
      const usable = cells.filter(c => !c.disabled);
      const button = popup.querySelector(`[data-step="${target}"]:not(:disabled)`);
      (button || (target === "last" ? usable.at(-1) : target === "first" ? usable[0]
        : usable.find(c => c.getAttribute("aria-pressed") === "true") || usable[0])).focus({ preventScroll: true });
      reveal();
    }
    popup.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close();
        button.focus({ preventScroll: true });
        return;
      }
      const wide = popup.querySelector(".quarters") ? 2 : columns;
      const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -wide, ArrowDown: wide }[event.key];
      const cells = [...popup.querySelectorAll(".month-cell:not(:disabled)")], at = cells.indexOf(document.activeElement);
      const turn = by => {
        const next = years[years.indexOf(year) + by];
        if (choosingYear || !next) return;
        year = next;
        draw(by < 0 ? "last" : "first");
      };
      if (event.key === "PageUp" || event.key === "PageDown") turn(event.key === "PageUp" ? -1 : 1);
      else if (move && at >= 0) {
        if (cells[at + move]) { cells[at + move].focus({ preventScroll: true }); reveal(); } else turn(Math.sign(move));
      }
      else return;
      event.preventDefault();
    });
    popup.addEventListener("focusout", event => {
      if (event.relatedTarget && !popup.contains(event.relatedTarget) && event.relatedTarget !== button) close();
    });
    document.body.append(popup);
    draw();
    const box = button.getBoundingClientRect(), { offsetWidth: width, offsetHeight: height } = popup;
    const above = box.bottom + height + 12 > innerHeight && box.top > height + 12;
    popup.style.left = Math.max(8, Math.min(box.left, document.documentElement.clientWidth - width - 8)) + scrollX + "px";
    popup.style.top = (above ? box.top - height - 6 : box.bottom + 6) + scrollY + "px";
    button.setAttribute("aria-expanded", "true");
    document.addEventListener("pointerdown", outside);
  }
  button.addEventListener("click", () => button.getAttribute("aria-expanded") === "true" ? close() : open());
  button.addEventListener("keydown", event => {
    if (event.key !== "ArrowDown") return;
    event.preventDefault();
    open();
  });
  input.tabIndex = -1;
  input.setAttribute("aria-hidden", "true");
  return el("label", { for: button.id }, label, el("span", { class: "month-control" }, input, button));
}
