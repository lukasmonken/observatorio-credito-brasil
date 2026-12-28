import assert from "node:assert/strict";
import test from "node:test";
import { edition } from "../src/version.js";

test("Edição do site vem do código e da base citados no index", () => {
  const html = '<script type="module" src="assets/app-AB12.js"></script><a href="data-0123456789abcdef.json">base</a>';
  assert.deepEqual(edition(html), { code: "assets/app-AB12.js", data: "data-0123456789abcdef.json" });
  // Uma página de erro do servidor não pode ser confundida com uma versão nova.
  assert.equal(edition("<h1>502 Bad Gateway</h1>"), null);
});
