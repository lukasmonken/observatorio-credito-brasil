import test from "node:test";
import assert from "node:assert/strict";
import { embedCode, embedPeriod, embedQuery, readEmbed } from "../src/embed-options.js";

test("endereço do gráfico guarda séries, medida, período e tema", () => {
  const query = embedQuery({ codes: [433, 189], metric: "inflation12", start: "2015-03-01", end: "2019-12-01", theme: "dark" });
  assert.deepEqual(readEmbed("?" + query), { codes: [433, 189], metric: "inflation12", start: "2015-03-01", end: "2019-12-01", years: undefined, theme: "dark" });
  const rolling = embedQuery({ codes: [432], metric: "original", start: "2015-03-01", years: "5", theme: "light" });
  assert.equal(rolling, "series=432&medida=original&anos=5");
  assert.equal(readEmbed("?" + rolling).years, 5);
});

test("endereço inválido é recusado", () => {
  for (const text of ["", "?series=", "?series=../site", "?series=433,189", "?series=433&medida=<b>", "?series=" + Array(13).fill(0).map((_, i) => i + 1).join(".")])
    assert.equal(readEmbed(text), null, text);
  const loose = readEmbed("?series=433&inicio=2015-13&fim=x&anos=-1&tema=x");
  assert.deepEqual([loose.start, loose.end, loose.years, loose.theme], [undefined, undefined, undefined, "light"]);
});

test("período móvel acompanha o último dado e o código não quebra o HTML", () => {
  assert.deepEqual(embedPeriod(["2021-10-01", "2026-11-01"], { years: 5 }), { start: "2021-11-01", end: "2026-11-01" });
  assert.deepEqual(embedPeriod(["2021-10-01"], {}), { start: "0000", end: "9999" });
  assert.match(embedCode("https://x/embed.html?series=1&medida=a", 'A "b" <c>'), /src="https:\/\/x\/embed\.html\?series=1&amp;medida=a" title="A &quot;b&quot; &lt;c&gt;"/);
});
