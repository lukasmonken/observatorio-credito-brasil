const escape = value => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const wrap = (value, width) => {
  const words = String(value ?? "").split(/\s+/), lines = [];
  let line = "";
  for (const word of words) { if ((line + " " + word).length > width && line) { lines.push(escape(line)); line = ""; } line += (line ? " " : "") + word; }
  lines.push(escape(line)); return lines.join("<br>");
};
// Uma linha precisa de dois pontos. Um mês isolado deve permanecer visível.
export const lineMode = values => values.filter(Number.isFinite).length === 1 ? "markers" : "lines";
export const breakColor = dark => dark ? "#f0b562" : "#a15b08";
export function exportFigure(traces, layout, meta, options = {}) {
  const width = [1000, 1200, 1600].includes(Number(options.width)) ? Number(options.width) : 1200;
  const height = [700, 900, 1100].includes(Number(options.height)) ? Number(options.height) : 900;
  const size = [12, 16, 20].includes(Number(options.fontSize)) ? Number(options.fontSize) : 16;
  const dark = options.theme === "dark", fg = dark ? "#eeeeee" : "#24292e", bg = dark ? "#151515" : "#ffffff";
  const decimals = meta.rollingCorrelation
    ? { minimumFractionDigits: 3, maximumFractionDigits: 3 }
    : { maximumFractionDigits: 2 };
  const points = traces.reduce((n, t) => n + t.y.filter(v => typeof v === "number" && Number.isFinite(v)).length, 0);
  const labels = options.labels === "all" && points > 60 ? "last" : options.labels || "none";
  const rollingLine = meta.rollingCorrelation && (options.kind || "line") === "line";
  const cloned = traces.map((trace, index) => {
    const t = structuredClone(trace), scatter = meta.scatter;
    const color = /^#[0-9a-f]{6}$/i.test(options.colors?.[index]) ? options.colors[index] : t.line?.color || t.marker?.color || "#1f4e96";
    // A imagem usa a mesma escala do eixo da tela.
    const divisor = meta.divisors?.[t.yaxis === "y2" ? "yaxis2" : "yaxis"];
    if (divisor) t.y = t.y.map(v => Number.isFinite(v) ? v / divisor : v);
    t.visible = true; t.name = wrap(t.name || "Série", 60); t.showlegend = true;
    t.line = { ...t.line, color }; t.marker = { ...t.marker, color, size: rollingLine ? t.marker?.size ?? 6 : 6 };
    t.type = !scatter && options.kind === "bar" ? "bar" : "scatter";
    if (t.type === "bar") { delete t.mode; delete t.line; delete t.connectgaps; }
    else {
      if (scatter || options.kind === "points") t.mode = "markers";
      else if (!rollingLine) t.mode = lineMode(t.y);
      t.connectgaps = false;
    }
    const last = t.y.findLastIndex(v => typeof v === "number" && Number.isFinite(v));
    const suffix = t.meta?.unit?.startsWith("%") ? t.meta.unit : "";
    t.text = t.y.map((v, i) => typeof v === "number" && Number.isFinite(v) && (labels === "all" || labels === "last" && i === last) ? v.toLocaleString("pt-BR", decimals) + suffix : "");
    if (labels !== "none") {
      if (t.type !== "bar") t.mode += "+text";
      t.textposition = t.type === "bar" ? "outside" : "top center";
      t.textfont = {color: fg, size}; t.cliponaxis = false;
      // Sem isto, o Plotly encolhe o texto até a largura da barra.
      if (t.type === "bar") { t.constraintext = "none"; t.textangle = 0; }
    }
    return t;
  });
  const axis = base => ({...base, range: undefined, autorange: true, fixedrange: true, visible:true, showticklabels:true, tickfont:{size}, title:{...base?.title,font:{size},standoff:10}, automargin:true, gridcolor:dark?"#333":"#e5e5e5", zerolinecolor:dark?"#666":"#999"});
  const title = String(options.title || meta.title || "Observatório de Crédito Brasil").slice(0, 180);
  const subtitle = String(options.subtitle ?? meta.subtitle ?? "").slice(0, 160);
  const footer = [
    meta.source, meta.period, "Coleta: " + (meta.asOf?.split("-").reverse().join("/") || "não informada"),
    meta.recessions?.length && layout.shapes?.some(s => s.type === "rect") && "Faixas de recessão (CODACE/FGV)",
    layout.shapes?.some(s => s.type === "line") && meta.methodologyBreak?.label,
    layout.shapes?.some(s => s.type === "line") && meta.dividers?.label,
    layout.shapes?.some(s => s.type === "rect") && meta.target?.label,
  ].filter(Boolean).join(" · ");
  // As margens seguem o conteúdo. Os eixos ganham espaço próprio com automargin.
  const pad = 24, room = width - 2 * pad - size * 4, legendSize = Math.max(12, size - 2);
  const chars = fontSize => Math.floor(room / (fontSize * .55));
  const lineCount = text => text.split("<br>").length;
  const heading = wrap(title, chars(size + 6)), subheading = subtitle && wrap(subtitle, chars(size));
  const subHeight = subtitle ? lineCount(subheading) * size * 1.3 + 4 : 0;
  const headingHeight = lineCount(heading) * (size + 6) * 1.3 + subHeight;
  // Com uma série já citada no título, a legenda só repetiria o nome.
  const showlegend = !meta.rollingCorrelation && (traces.length > 1 || !title.includes(traces[0]?.name || "Série"));
  const names = cloned.map(t => t.name), longest = Math.max(...names.flatMap(n => n.split("<br>")).map(n => n.length));
  const entry = Math.min(room, Math.ceil(longest * legendSize * .55) + 16);
  const legendRows = Math.ceil(names.length / Math.max(1, Math.floor(room / (entry + 45))));
  const legendHeight = showlegend ? legendRows * (Math.max(...names.map(lineCount)) * legendSize * 1.3 + 6) + 10 : 0;
  const caption = wrap(footer, chars(12)), ticksHeight = size * 2.6 + 10 + (layout.xaxis?.title?.text ? size * 1.6 : 0);
  const labelLength = labels === "none" ? 0 : Math.max(...cloned.flatMap(t => t.text.map(v => v.length)));
  const gap = legendHeight + (labelLength ? size : 0) + 12;
  const result = {...structuredClone(layout), width, height, autosize:false, template:undefined,
    title:{text:heading,xref:"paper",x:0,xanchor:"left",y:1-pad/height,yanchor:"top",font:{size:size+6,color:fg}},
    font:{family:"Arial, sans-serif",size,color:fg},paper_bgcolor:bg,plot_bgcolor:bg,separators:",.",
    margin:{l:pad,r:pad+labelLength*size*.3,t:pad+headingHeight+gap,b:ticksHeight+lineCount(caption)*16+14},showlegend,barmode:"group",
    legend:{orientation:"h",x:0,xanchor:"left",yref:"container",y:1-(pad+headingHeight)/height,yanchor:"top",entrywidth:entry,entrywidthmode:"pixels",font:{size:legendSize,color:fg},bgcolor:"rgba(0,0,0,0)"},
    xaxis:axis(layout.xaxis),yaxis:axis(layout.yaxis),
    annotations:[{text:caption,xref:"paper",yref:"paper",x:0,y:0,yshift:-ticksHeight,xanchor:"left",yanchor:"top",showarrow:false,align:"left",font:{size:12,color:fg}},
      ...(subtitle?[{text:subheading,xref:"paper",yref:"paper",x:0,y:1,yshift:gap+subHeight,xanchor:"left",yanchor:"top",showarrow:false,align:"left",font:{size,color:fg}}]:[])],
  };
  for (const key of Object.keys(meta.divisors || {})) for (const name of ["tickmode", "tickvals", "ticktext"]) delete result[key][name];
  if (meta.rollingCorrelation) {
    result.yaxis.autorange = false;
    result.yaxis.range = [-1, 1];
  }
  if (layout.yaxis2) result.yaxis2 = axis(layout.yaxis2);
  for (const shape of result.shapes || []) {
    if (shape.type === "line" && shape.x0 === meta.methodologyBreak?.date)
      shape.line.color = breakColor(dark);
  }
  return {data:cloned,layout:result,notice: options.labels === "all" && points > 60 ? "Para evitar sobreposição em mais de 60 pontos, os rótulos aparecem apenas no último valor de cada série." : ""};
}

export function attachExport(Plotly, node, traces, layout, meta) {
  if (!node.isConnected) return;
  const make = (tag, props = {}, ...children) => {
    const item = Object.assign(document.createElement(tag), props);
    item.append(...children);
    return item;
  };
  const dialog = make("dialog", { className: "export-dialog" });
  dialog.setAttribute("aria-label", "Baixar gráfico");
  const open = make("button", { type: "button", className: "export-open", textContent: "Baixar gráfico" });
  open.setAttribute("aria-haspopup", "dialog");
  const panel = make("div", { className: "chart-export" }, open, dialog);
  if (meta.onEmbed) dialog.before(make("button", { type: "button", className: "export-open", textContent: "Incorporar", title: "Incorporar o gráfico em outro site", onclick: meta.onEmbed }));
  const form = make("div", { className: "export-controls" });
  const fields = {};
  function field(key, label, values, initial, type="text") {
    const control = make(values ? "select" : "input");
    control.setAttribute("aria-label", label);
    control.dataset.exportField = key;
    if (values) for (const [value, textContent] of values) control.append(make("option", { value, textContent }));
    else { control.type = type; control.maxLength = key === "title" ? 180 : 160; }
    control.value = initial;
    form.append(make("label", { className: type === "text" && !values ? "wide" : "" }, label, control));
    fields[key] = control;
  }
  field("kind","Tipo de gráfico",meta.scatter?[["points","Dispersão"]]:[["line","Linhas"],["bar","Barras"],["points","Pontos"]],meta.scatter?"points":"line");
  field("labels","Rótulos de valores",[["none","Sem rótulos"],["last","Último valor"],["all","Todos (até 60 pontos)"]],"last");
  traces.forEach((t,i)=>field("color"+i,"Cor · "+(t.name||"Série "+(i+1)),null,t.line?.color||t.marker?.color||"#1f4e96","color"));
  field("theme","Fundo",[["light","Claro"],["dark","Escuro"]],"light");
  field("fontSize","Tamanho do texto",[[12,"12"],[16,"16"],[20,"20"]],16);
  field("title","Título",null,meta.title);
  field("subtitle","Subtítulo",null,meta.subtitle || "");
  field("width","Largura (px)",[[1000,"1000"],[1200,"1200"],[1600,"1600"]],1200);
  field("height","Altura (px)",[[700,"700"],[900,"900"],[1100,"1100"]],700);
  field("format","Formato",[["png","PNG"],["svg","SVG (vetorial)"]],"png");
  field("scale","Resolução PNG",[[1,"Normal (1×)"],[2,"Alta (2×)"]],1);
  form.append(make("p", { className: "note wide", textContent: "A imagem inclui todas as séries e o período dos filtros, sem o zoom nem as ocultações da legenda. " +
    (meta.rollingCorrelation
      ? "A escala vai de −1 a 1. Os rótulos mostram a correlação com três casas decimais."
      : "Fonte, data da coleta e unidades acompanham o arquivo. Os rótulos usam até duas casas decimais.") }));
  const close = make("button", { type: "button", textContent: "Fechar", onclick: () => dialog.close() });
  const status = make("p", { className: "note" });
  status.setAttribute("role", "status");
  const preview = make("img", { className: "export-preview", alt: "Prévia do arquivo para download", hidden: true });
  const link = make("a", { className: "export-download", textContent: "Baixar imagem" });
  link.setAttribute("role", "link");
  dialog.append(
    make("header", {}, make("strong", { textContent: "Baixar gráfico" }), close),
    make("div", { className: "export-body" }, make("div", { className: "export-stage" }, preview), form),
    make("footer", {}, status, link));
  const context = node.nextElementSibling;
  (context?.classList.contains("methodology-break") ? context : node).after(panel);

  let wanted = 0, shown = 0, running = false, timer;
  // Cada alteração refaz a prévia. O link só volta quando ela corresponde às opções escolhidas.
  function change(delay = 250) {
    wanted++;
    link.removeAttribute("href");
    link.setAttribute("aria-disabled", "true");
    dialog.setAttribute("aria-busy", "true");
    status.textContent = "Atualizando a prévia…";
    fields.scale.disabled = fields.format.value === "svg";
    clearTimeout(timer);
    timer = setTimeout(update, delay);
  }
  async function update() {
    if (running) return;
    running = true;
    while (shown !== wanted && dialog.isConnected) {
      const current = wanted;
      const target = make("div");
      target.style.cssText = "position:absolute;left:-20000px;top:0;";
      document.body.append(target);
      let message;
      try {
        const options = Object.fromEntries(Object.entries(fields).map(([key, input]) => [key, input.value]));
        options.colors = traces.map((_, i) => options["color" + i]);
        const figure = exportFigure(traces, layout, meta, options);
        await Plotly.newPlot(target, figure.data, figure.layout, { staticPlot: true, displayModeBar: false });
        // Os eixos já reservaram o próprio espaço. Falta afastar os textos das bordas.
        const { l, r } = target._fullLayout._size;
        await Plotly.relayout(target, { "margin.l": l + 16, "margin.r": Math.max(r, figure.layout.margin.r) + (layout.yaxis2 ? 16 : 0) });
        const url = await Plotly.toImage(target, { format: options.format, width: figure.layout.width, height: figure.layout.height,
          scale: options.format === "png" ? Number(options.scale) : 1 });
        if (current === wanted) {
          preview.src = link.href = url;
          preview.hidden = false;
          link.download = "observatorio-grafico." + options.format;
          link.removeAttribute("aria-disabled");
          message = figure.notice || "O arquivo será igual a esta prévia.";
        }
      } catch { message = "Não foi possível gerar a imagem. Altere uma opção para tentar de novo."; }
      finally { Plotly.purge(target); target.remove(); }
      shown = current;
      if (current === wanted) { status.textContent = message; dialog.setAttribute("aria-busy", "false"); }
    }
    running = false;
  }
  form.addEventListener("input", () => change());
  open.addEventListener("click", () => { dialog.showModal(); if (!link.hasAttribute("href")) change(0); });
  dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
}
