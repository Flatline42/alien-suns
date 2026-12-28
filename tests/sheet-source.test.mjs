/**
 * The sheet needs Foundry to run, so these only check its source for a slip that once shipped: using `system` in
 * `_prepareContext` before `const system = actor.system;` (v0.1.0 could not open any sheet).
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("_prepareContext declares system before it uses it", () => {
  const source = fs.readFileSync(new URL("../module/sheets/actor-sheet.mjs", import.meta.url), "utf8");
  const body = source.slice(source.indexOf("async _prepareContext"));
  const declared = body.indexOf("const system = actor.system");
  assert.ok(declared > 0, "the declaration is there");
  assert.equal(/(^|[^.\w])system\./m.test(body.slice(0, declared)), false, "system is used before it is declared");
});
