// Imagem quadrada ou vertical com os números em destaque da tela, os filtros, a data e a fonte.
const font = (weight, size) => weight + ' ' + size + 'px "Libre Franklin Variable", Arial, sans-serif';
const clean = text => text.replace(/\s+/g, " ").trim();

// Junta as partes de um texto formado por vários elementos, trocando a seta pelo texto do leitor de tela.
export function textOf(node) {
  if (node.nodeType === 3) return clean(node.data);
  if (node.getAttribute?.("aria-hidden") === "true") return "";
  const parts = [...node.childNodes];
  if (parts.some(p => p.nodeType === 3 && p.data.trim())) return clean(parts.map(p => p.nodeType === 3 ? p.data : textOf(p)).join(""));
  return parts.map(textOf).filter(Boolean).join(" · ").replaceAll(". · ", ": ");
}

function chosenFilters(main, before) {
  return [...main.querySelectorAll(".filters label")].filter(l => before.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_PRECEDING).map(label => {
    const control = label.querySelector("select, input");
    const value = control?.selectedOptions ? control.selectedOptions[0]?.text : control?.value;
    const name = clean([...label.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join(" ")).replace(/\s*\(R\$\)/, "");
    return name && value && value !== "Nenhum selecionado" ? { name, value: clean(value) } : null;
  }).filter(Boolean);
}

// Um cartão por número e, quando há mais de um no mesmo bloco, um resumo com até quatro.
export function readCards(main) {
  const heading = clean(main.querySelector("h2").textContent), tab = main.querySelector(".panel-views [aria-current]");
  const source = clean(main.querySelector("#metadata").textContent).replace(/ · Histórico.*$/, "");
  const cards = [];
  for (const group of main.querySelectorAll(".kpis")) {
    const items = [...group.querySelectorAll(".kpi")].map(kpi => {
      const [label, value, ...rest] = kpi.children;
      return { label: textOf(label), value: clean(value.textContent), detail: rest.map(textOf).filter(Boolean).join(" · ") };
    }).filter(item => /\d/.test(item.value));
    if (!items.length) continue;
    const titles = [...main.querySelectorAll("h3")].filter(h => !h.closest(".kpi") && group.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_PRECEDING);
    const title = titles.length ? clean(titles.at(-1).textContent) : tab ? clean(tab.textContent) : heading;
    const context = chosenFilters(main, group).filter(f => !title.includes(f.value)).map(f => f.name + ": " + f.value).join(" · ");
    const shared = { title, context, page: tab ? clean(tab.textContent) : heading, source };
    if (items.length > 1) cards.push({ ...shared, name: "Resumo · " + title, items: items.slice(0, 4) });
    cards.push(...items.map(item => ({ ...shared, name: item.label + " · " + item.value, items: [item] })));
  }
  return cards;
}

export function wrapText(measure, text, width, most = Infinity) {
  const lines = [];
  let line = "";
  for (const word of text.split(" ").filter(Boolean)) {
    if (line && measure(line + " " + word) > width) { lines.push(line); line = word; } else line += (line ? " " : "") + word;
  }
  if (line) lines.push(line);
  if (lines.length <= most) return lines;
  let end = lines[most - 1];
  while (end && measure(end + "…") > width) end = end.slice(0, -1);
  return [...lines.slice(0, most - 1), end.trimEnd() + "…"];
}

export async function drawCard(canvas, card, height, site) {
  await Promise.all([400, 600, 700].map(w => document.fonts.load(font(w, 40), "Aç")));
  const width = 1080, pad = 80, room = width - 2 * pad, g = canvas.getContext("2d");
  Object.assign(canvas, { width, height });
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, width, height);
  g.fillStyle = "#0b1f3f"; g.fillRect(0, 0, width, 116);
  g.textBaseline = "alphabetic";
  const measure = text => g.measureText(text).width;
  const write = (text, y, weight, size, color, most, leading = 1.3) => {
    g.font = font(weight, size); g.fillStyle = color;
    for (const line of wrapText(measure, text, room, most)) { y += size * leading; g.fillText(line, pad, y); }
    return y;
  };
  g.fillStyle = "#ffffff"; g.font = font(700, 36); g.fillText("Observatório Econômico do Brasil", pad, 71);

  // O rodapé é medido primeiro: a fonte nunca é cortada pelo conteúdo.
  g.font = font(400, 24);
  const foot = [...wrapText(measure, "Fonte: " + card.source.replace(/^Fonte: /, ""), room, 3), site];
  const floor = height - pad + 10 - foot.length * 34;
  g.strokeStyle = "#c9d1dc"; g.lineWidth = 2; g.beginPath(); g.moveTo(pad, floor); g.lineTo(width - pad, floor); g.stroke();
  g.fillStyle = "#55606f"; foot.forEach((line, i) => g.fillText(line, pad, floor + 40 + i * 34));

  const single = card.items.length === 1, top = 116 + (height > width ? 90 : 44);
  let y = write(card.title === card.page ? card.title : card.page + " · " + card.title, top, 700, single ? 42 : 38, "#0b1f3f", 3, 1.25);
  if (card.context) y = write(card.context, y + 14, 400, 24, "#55606f", 9);
  y += single ? 0 : 18;
  const space = floor - y, each = Math.min(space / card.items.length, 340), k = Math.min(1.7, Math.max(1, each / 190));
  card.items.forEach(({ label, value, detail }, i) => {
    const start = y + (single ? Math.max(40, (space - 420) / 2) : i * each);
    if (!single) { g.strokeStyle = "#e3e7ed"; g.beginPath(); g.moveTo(pad, start + 6); g.lineTo(width - pad, start + 6); g.stroke(); }
    let line = write(label, start + (single ? 0 : 12), 600, single ? 44 : 28 * k, "#24292e", single ? 2 : 1);
    let size = single ? 150 : Math.min(66 * k, each * 0.32);
    g.font = font(700, size);
    while (measure(value) > room && size > 30) g.font = font(700, --size);
    line = write(value, line, 700, size, "#1f4e96", 2, 1.12);
    if (detail) write(detail, line + (single ? 18 : 2), 400, single ? 32 : 23 * k, "#55606f", single ? 4 : 1);
  });
}

export function openSocial(box, main, { el, note }) {
  const cards = readCards(main);
  if (!cards.length) return void box.append(note("Esta tela não tem números em destaque. Use Baixar gráfico, ao lado do gráfico."));
  const field = (id, label, options) => {
    const control = el("select", { id, onchange: () => update() }, ...options.map(([value, text]) => el("option", { value }, text)));
    return [control, el("label", { for: id }, label, control)];
  };
  const [which, whichLabel] = field("social-card", "O que mostrar", cards.map((c, i) => [i, c.name]));
  const [shape, shapeLabel] = field("social-shape", "Formato", [[1080, "Quadrado, para o feed"], [1920, "Vertical, para stories"]]);
  const canvas = el("canvas", { class: "social-preview", role: "img" }), status = el("p", { class: "note", role: "status" });
  const save = el("a", { class: "social-download", role: "link", "aria-disabled": "true" }, "Baixar imagem");
  const send = el("button", { type: "button", hidden: true, onclick: () => navigator.share({ files: [file] }).catch(() => {}) }, "Compartilhar");
  const site = location.host + location.pathname.replace(/\/(index\.html)?$/, "");
  let file, wanted = 0;
  async function update() {
    const turn = ++wanted, card = cards[which.value];
    save.removeAttribute("href"); save.setAttribute("aria-disabled", "true"); send.hidden = true;
    try {
      const draft = document.createElement("canvas");
      await drawCard(draft, card, Number(shape.value), site);
      const blob = await new Promise((done, fail) => draft.toBlob(b => b ? done(b) : fail(new Error("Imagem vazia")), "image/png"));
      if (turn !== wanted || !box.isConnected) return;
      canvas.width = draft.width; canvas.height = draft.height;
      canvas.getContext("2d").drawImage(draft, 0, 0);
      canvas.setAttribute("aria-label", "Prévia da imagem. " + card.title + ". " + card.items.map(i => i.label + ": " + i.value).join(". "));
      const name = "observatorio-" + card.items[0].label.normalize("NFD").replace(/[^\w ]/g, "").trim().toLowerCase().replace(/ +/g, "-").slice(0, 40) + ".png";
      file = new File([blob], name, { type: "image/png" });
      const reader = new FileReader();
      reader.onload = () => {
        if (turn !== wanted) return;
        save.href = reader.result; save.download = name; save.removeAttribute("aria-disabled");
      };
      reader.readAsDataURL(blob);
      send.hidden = !navigator.canShare?.({ files: [file] });
      status.textContent = "O arquivo será igual a esta prévia.";
    } catch { if (turn === wanted) status.textContent = "Não foi possível gerar a imagem. Recarregue a página."; }
  }
  box.append(el("div", { class: "filters" }, whichLabel, shapeLabel), canvas, el("div", { class: "actions" }, save, send), status,
    note("Os filtros, a data e a fonte vão na imagem. Em simulações, os valores digitados também aparecem. Confira antes de publicar."));
  update();
}
