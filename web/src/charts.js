import { attachExport, breakColor, lineMode } from "./chart-export.js";
import Plotly from "plotly.js-basic-dist-min";
import { colors, finite, monthDate, monthNumber, themeColor } from "./model.js";
const plotOptions = {
  responsive: true,
  displaylogo: false,
  scrollZoom: false,
  modeBarButtonsToRemove: ["toImage"],
  locale: "pt-BR",
  locales: {
    "pt-BR": {
      dictionary: {
        "Share chart...": "Compartilhar gráfico no Plotly",
        "Share chart": "Compartilhar gráfico",
        "This chart will be uploaded to {Plotly Cloud} to create a sharing link. Only you can see it until you change its visibility.":
          "O gráfico será enviado ao {Plotly Cloud} para criar um link. Só você poderá vê-lo até alterar a visibilidade.",
        "If you don't have a Plotly Cloud account yet, you'll have a chance to create one.":
          "Você poderá criar uma conta no Plotly Cloud se ainda não tiver uma.",
        "This chart will be sent to {serverUrl}.": "O gráfico será enviado para {serverUrl}.",
        Cancel: "Cancelar",
        Share: "Compartilhar",
        Zoom: "Selecionar área para ampliar",
        Pan: "Mover gráfico",
        "Zoom in": "Ampliar",
        "Zoom out": "Reduzir",
        Autoscale: "Ajustar escala",
        "Reset axes": "Restaurar eixos",
        "Box Select": "Selecionar área retangular",
        "Lasso Select": "Selecionar área à mão livre",
        "Show closest data on hover": "Exibir ponto mais próximo",
        "Compare data on hover": "Comparar valores",
      },
    },
  },
};

function chartLayout() {
  const dark = document.documentElement.dataset.theme === "dark";
  return {
  font: { family: "'Libre Franklin Variable', Arial, sans-serif", size: 13, color: dark ? "#a3b1c6" : "#54627a" },
  paper_bgcolor: dark ? "#0e1a2b" : "#ffffff",
  plot_bgcolor: dark ? "#0e1a2b" : "#ffffff",
  margin: { l: 4, r: 12, t: 12, b: 30 },
  height: 340,
  separators: ",.",
  hovermode: "x unified",
  legend: { orientation: "h", x: 0, xanchor: "left", y: 1.05, yanchor: "bottom", font: { size: 13, color: dark ? "#e6ecf5" : "#10233f" } },
  xaxis: {
    showgrid: false,
    linecolor: dark ? "#61738f" : "#8291a8",
    tickformat: "%m/%Y",
    tickformatstops: [{ dtickrange: ["M12", null], value: "%Y" }],
    hoverformat: "%m/%Y",
    automargin: true,
  },
  yaxis: { gridcolor: dark ? "#223349" : "#e6ebf2", zerolinecolor: dark ? "#61738f" : "#8291a8", automargin: true },
  hoverlabel: { bgcolor: dark ? "#15253b" : "#fff", bordercolor: dark ? "#61738f" : "#8291a8", font: { color: dark ? "#e6ecf5" : "#10233f" } },
};
}

const hiddenTitle = text => ({ text, standoff: 0, font: { size: 1, color: "rgba(0,0,0,0)" } });

function contextShapes(series, meta) {
  if (!meta.recessions?.length && !meta.methodologyBreak) return [];
  const dates = series.flatMap(s => s.rows.filter(r => finite(r[s.metric])).map(r => r.date)).sort();
  const first = dates[0], last = dates.at(-1);
  const shapes = [];
  // Limitar à parte observada para que as faixas não ampliem o eixo de datas.
  for (const { start, end } of meta.recessions || []) {
    const x0 = start < first ? first : start, x1 = end > last ? last : end;
    if (x0 < x1) shapes.push({
      type: "rect", xref: "x", x0, x1, yref: "paper", y0: 0, y1: 1,
      layer: "below", line: { width: 0 }, fillcolor: "rgba(125,133,144,0.18)",
    });
  }
  const date = meta.methodologyBreak?.date;
  if (date >= first && date <= last) shapes.push({
    type: "line", xref: "x", x0: date, x1: date, yref: "paper", y0: 0, y1: 1,
    line: { color: breakColor(document.documentElement.dataset.theme === "dark"), width: 2, dash: "dash" },
  });
  return shapes;
}

export async function drawLines(node, series, units, meta = {}) {
  if (!node.isConnected) return;
  const layout = chartLayout();
  if (units.length === 1 && units[0] === "R$ milhões") {
    layout.yaxis.exponentformat = "none";
    layout.yaxis.separatethousands = true;
  }
  if (!series.some((s) => s.rows.some((r) => finite(r[s.metric])))) {
    node.textContent =
      "Sem valores disponíveis para essa transformação no período.";
    return;
  }
  const overview = node.closest(".overview-chart")?.dataset.series;
  if (overview === "20539" || overview === "21084") {
    layout.height = Math.min(310, Math.max(202, Math.round(window.innerHeight * 0.265)));
    layout.margin = { l: 4, r: 14, t: 10, b: 34 };
    layout.xaxis = {
      ...layout.xaxis, type: "date", showticklabels: true, ticks: "outside",
      ticklen: 5, tickcolor: layout.xaxis.linecolor, tickangle: 0,
      tickformatstops: [{ dtickrange: ["M12", null], value: "%Y" }],
      hoverformat: "%m/%Y",
    };
    if (overview === "21084") layout.yaxis.rangemode = "tozero";
  }
  // Duas janelas podem cobrir calendários distintos. No eixo relativo, a
  // referência civil de cada ponto continua visível no texto de interação.
  if (meta.elapsedUnit) {
    const count = Math.max(...series.map(s => s.rows.length));
    layout.xaxis = { ...layout.xaxis, type: "linear", tickformat: "d", tick0: 1,
      dtick: Math.max(1, Math.ceil(count / 10)), title: { text: meta.elapsedUnit + " do período" } };
  }
  layout.shapes = meta.elapsedUnit ? [] : contextShapes(series, meta);
  const traces = series.map((s) => ({
    type: "scatter",
    mode: lineMode(s.rows.map(r => r[s.metric])),
    name: s.name,
    x: s.rows.map((r, i) => meta.elapsedUnit ? i + 1 : r.date),
    meta: { unit: s.unit },
    customdata: s.rows.map(r => {
      const period = r.reference_period || (r.date.slice(5,7)+"/"+r.date.slice(0,4));
      return s.methodologyBreak && r.date === meta.methodologyBreak?.date
        ? period + "<br>" + meta.methodologyBreak.label : period;
    }),
    y: s.rows.map((r) => r[s.metric] ?? null),
    connectgaps: false,
    line: { color: themeColor(s.color), width: 2 },
    marker: { color: themeColor(s.color), size: 8 },
    yaxis: s.unit !== units[0] ? "y2" : "y",
    hovertemplate:
      "%{customdata}<br>%{y:,.3f}" + (s.unit.startsWith("%") ? "" : " ") + s.unit + "<extra>%{fullData.name}</extra>",
  }));
  node.replaceChildren();
  // A unidade fica na horizontal, acima do eixo. O título do eixo continua no
  // layout para a imagem exportada, mas não ocupa espaço na tela.
  const caption = document.createElement("div");
  caption.className = "chart-units";
  caption.append(...units.map(text => Object.assign(document.createElement("span"), { textContent: text })));
  node.before(caption);
  await Plotly.newPlot(
    node,
    traces,
    {
      ...layout,
      height: units.length > 1 ? 400 : layout.height,
      margin: { ...layout.margin, t: series.length > 1 ? 40 : layout.margin.t },
      yaxis: { ...layout.yaxis, title: hiddenTitle(units[0]) },
      ...(units.length > 1
        ? {
            yaxis2: {
              title: hiddenTitle(units[1]),
              overlaying: "y",
              side: "right",
              showgrid: false,
              automargin: true,
            },
          }
        : {}),
    },
    plotOptions,
  );
  attachExport(Plotly, node, node.data, node.layout, meta);
}

export async function drawRollingCorrelation(node, rows, meta) {
  if (!node.isConnected) return;
  const layout = chartLayout();
  const y = rows.map(row => finite(row.r) ? row.r : null);
  if (!y.some(finite)) {
    node.textContent = "Nenhuma janela com correlação disponível neste período.";
    return;
  }
  const x = rows.map(row => row.date);
  const month = date => date.slice(5, 7) + "/" + date.slice(0, 4);
  const prior = date => month(monthDate(monthNumber(date) - meta.lag));
  // A escala automática pode sugerir duas marcas por mês nos recortes curtos.
  const ticks = x.length <= 4 ? x : Array.from({ length: 4 }, (_, i) => x[Math.round(i * (x.length - 1) / 3)]);
  const color = themeColor(colors[0]);
  const trace = {
    type: "scatter", name: "Pearson · " + meta.months + " meses",
    x, y, mode: lineMode(y) === "markers" ? "markers" : "lines+markers",
    connectgaps: false, cliponaxis: false, line: { color, width: 2 },
    // As pontas de cada trecho incluem os meses isolados entre duas lacunas.
    marker: { color, size: y.map((_, i) => finite(y[i - 1]) && finite(y[i + 1]) ? 0 : 7) },
    customdata: rows.map(row => [
      month(row.start) + " a " + month(row.date),
      prior(row.start) + " a " + prior(row.date), row.n,
    ]),
    hovertemplate: "<b>r = %{y:.3f}</b> · n = %{customdata[2]} pares" +
      "<br>Y · %{customdata[0]}<br>X · %{customdata[1]}<extra></extra>",
  };
  node.replaceChildren();
  await Plotly.newPlot(node, [trace], {
    ...layout, height: undefined, autosize: true, hovermode: "closest",
    xaxis: {
      ...layout.xaxis, type: "date", title: { text: "Fim da janela de Y" },
      tickformatstops: [{ dtickrange: ["M12", null], value: "%Y" }],
      ...(x.length > 1 ? { autorangeoptions: { minallowed: Date.parse(x[0]), maxallowed: Date.parse(x.at(-1)) } } : {}),
      ...(x.length <= 18 ? { tickmode: "array", tickvals: ticks, ticktext: ticks.map(month) } : {}),
    },
    yaxis: {
      ...layout.yaxis, title: { text: "r de Pearson" }, fixedrange: true,
      range: [-1, 1], autorange: false, dtick: 0.5, tickformat: ".1f",
      zeroline: true, zerolinewidth: 1.5, zerolinecolor: layout.yaxis.zerolinecolor,
    },
  }, plotOptions);
  attachExport(Plotly, node, node.data, node.layout, { ...meta, rollingCorrelation: true });
}

export async function drawScatter(node, pairs, xunit, yunit, meta = {}) {
  if (!node.isConnected) return;
  const layout = chartLayout();
  node.replaceChildren();
  await Plotly.newPlot(
    node,
    [
      {
        type: "scatter",
        mode: "markers",
        x: pairs.map((p) => p.x),
        y: pairs.map((p) => p.y),
        text: pairs.map((p) => p.date.slice(0, 7)),
        marker: { color: themeColor(colors[0]), size: 6, opacity: 0.75 },
        hovertemplate: "%{text}<br>X: %{x:,.3f}<br>Y: %{y:,.3f}<extra></extra>",
      },
    ],
    {
      ...layout,
      hovermode: "closest",
      height: 400,
      xaxis: {
        ...layout.xaxis,
        type: "linear",
        tickformat: undefined,
        title: { text: "X · " + xunit },
      },
      yaxis: { ...layout.yaxis, title: { text: "Y · " + yunit } },
    },
    plotOptions,
  );
  attachExport(Plotly, node, node.data, node.layout, {...meta, scatter:true});
}
export function dispose(node) {
  if (node.classList.contains("js-plotly-plot")) Plotly.purge(node);
}
