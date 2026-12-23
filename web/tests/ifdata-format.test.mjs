import test from "node:test";
import assert from "node:assert/strict";
import { unpackIfdata } from "../src/ifdata-format.js";

const packed = () => ({
  schema_version: 2, count: 3, columns: ["date", "code", "name", "kind", "basel", "caveat"],
  values: [["2026-06-01", "2026-09-01", "2026-09-01"], [["C1", 2], ["00000002", 1]], [["A", 1], ["B", 2]],
    [["group", 2], ["independent", 1]], [15.123456789012, null, 0], [["", 3]]],
});

test("O IFData publicado por colunas volta às linhas originais, com zeros e ausências", () => {
  assert.deepEqual(unpackIfdata(packed()), [
    { date: "2026-06-01", code: "C1", name: "A", kind: "group", basel: 15.123456789012, caveat: "" },
    { date: "2026-09-01", code: "C1", name: "B", kind: "group", basel: null, caveat: "" },
    { date: "2026-09-01", code: "00000002", name: "B", kind: "independent", basel: 0, caveat: "" },
  ]);
});

test("Um IFData incompleto ou de outra versão é recusado", () => {
  for (const change of [d => { d.schema_version = 1; }, d => { d.count = 4; }, d => { d.values.pop(); },
    d => { d.values[4].pop(); }, d => { d.values[1][0][1] = 3; }, d => { delete d.values; }]) {
    const data = packed();
    change(data);
    assert.throws(() => unpackIfdata(data), /IFData/);
  }
});
