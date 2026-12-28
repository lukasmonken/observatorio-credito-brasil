// Gráficos das abas complementares. A própria tela é montada fora da página, com os mesmos filtros,
// e só o gráfico é aproveitado. Assim, o gráfico incorporado não tem uma conta separada.
import { el } from "./dom.js";
import { activeTopic } from "./extensions.js";
import { colors, number } from "./model.js";
import { readShare, shareHash } from "./share.js";

const month = date => date ? date.slice(5, 7) + "/" + date.slice(0, 4) : "—";
async function read(name) {
  const response = await fetch("./embed/" + name + ".json");
  if (!response.ok) throw new Error("Base indisponível: " + name);
  return response.json();
}

export async function loadPanel(hash, index) {
  const { page, state } = readShare(hash), topic = activeTopic(page, state);
  if (!topic?.embed) throw new Error("Gráfico indisponível para incorporação");
  const names = [topic.dataset || topic.id, ...(topic.also || [])];
  const [show, support, ...bases] = await Promise.all([topic.load(), read("apoio"), ...[topic.id, ...(topic.also || [])].map(id => read("base-" + id))]);
  const found = [], blank = () => el("div");
  const select = (key, label, options, initial) => {
    const values = options.map(o => String(Array.isArray(o) ? o[0] : o));
    if (!values.includes(state[key])) state[key] = values.includes(String(initial)) ? String(initial) : values[0];
    return el("label", { for: key }, label, el("select", { id: key }));
  };
  const drawLines = (plot, series, units, meta) => { if (meta.embed !== false) found.push({ series, units, meta }); };
  show({ main: el("main"), el, note: blank, message: blank, select, state, metric: blank, table: blank, details: blank, download: blank,
    number, month, colors, series: Map.groupBy(support.rows, r => r.code), render() {}, charts: () => Promise.resolve({ drawLines }),
    collectionDate: stamp => new Date(stamp).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }),
    data: { ...support, ...Object.fromEntries(names.map((name, i) => [name, bases[i]])) } });
  await new Promise(resolve => setTimeout(resolve));
  if (!found[index]) throw new Error("Gráfico não encontrado");
  return { ...found[index], link: shareHash(page, state) };
}
