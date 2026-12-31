import test from "node:test";
import assert from "node:assert/strict";
import { completeHtml, themeEdition } from "../src/complete-pdf.js";

const chapter = (name, edition) => ({ name, edition, facts: ["Frase 1 & cia.", "Frase 2.", "Frase 3."], html: `<!doctype html><html><head><title>x</title></head><body><header>${name}</header><main>dados</main></body></html>` });

test("Tema entra com o mês do boletim completo ou com o último publicado", () => {
  const editions = ["2026-10-01", "2026-09-01"];
  assert.equal(themeEdition(editions, "2026-11-01"), "2026-10-01");
  assert.equal(themeEdition(editions, "2026-10-01"), "2026-10-01");
  assert.equal(themeEdition(editions, "2025-12-01"), "2025-12-01");
  assert.equal(themeEdition([], "2025-12-01"), null);
  // Se faltar um mês no meio da fonte, vale o anterior.
  assert.equal(themeEdition(["2026-10-01", "2026-08-01"], "2026-09-01"), "2026-08-01");
});

test("Sumário aponta a página de cada tema e avisa quando um vai até o mês anterior", () => {
  const options = { edition: "2026-11-01", title: "novembro de 2026", asOf: "2026-12-31", font: "" };
  const html = completeHtml([chapter("Inflação", "2026-11-01"), chapter("PIB e atividade", "2026-10-01"), chapter("Contas públicas", "2026-11-01")], options);
  assert.deepEqual([...html.matchAll(/<b><a href="#tema-(\d)">(\d+)<\/a><\/b>/g)].map(m => [m[1], m[2]]), [["1", "3"], ["2", "7"], ["3", "11"]]);
  assert.equal(html.match(/<body>/g).length, 1);
  assert.equal(html.match(/<div class="chapter" id="tema-\d"><header>/g).length, 3);
  assert.match(html, /Novembro de 2026/);
  assert.match(html, /Frase 1 &amp; cia\./);
  assert.doesNotMatch(html, /Frase 3/);
  assert.match(html, /Alguns temas vão até um mês anterior ao da capa/);
  assert.doesNotMatch(completeHtml([chapter("Inflação", "2026-11-01"), chapter("Contas públicas", "2026-11-01")], options), /vão até um mês anterior/);
  // Mesmo com todos os temas no mesmo mês, o aviso compara com a capa.
  assert.match(completeHtml([chapter("Inflação", "2026-11-01"), chapter("Contas públicas", "2026-11-01")], { ...options, edition: "2026-12-01", title: "dezembro de 2026" }), /Os temas vão até um mês anterior ao da capa/);
});
