/**
 * Differential tests for rolls made with a tool: the modifier it gives, the Use it spends, and what a bad result does
 * to it, against the web companion app with the same dice. They skip themselves when the app is not on this machine.
 */
import {test, describe} from "node:test";
import assert from "node:assert/strict";
import {appPath, loadApp} from "./oracle/load-app.mjs";
import {appCharacter, between, pick, rng} from "./oracle/fixtures.mjs";
import {CONDITIONS, QUALITIES} from "../module/config/rules.mjs";
import {attributeDM, resolveRoll, stressTier} from "../module/rolls/engine.mjs";
import {toolError, toolModifier, toolOutcome, useTool} from "../module/rules/tools.mjs";

const app = appPath ? loadApp() : null;
const options = {skip: app ? false : "the web companion app is not on this machine"};
const conditionName = key => app.Engine.CONDS[CONDITIONS.findIndex(c => c.key === key)];
const qualityName = key => app.Engine.QUALS[QUALITIES.findIndex(q => q.key === key)];

describe("rolls with a tool match the app", options, () => {
  test("target number, Uses spent, wear and stress, with the same dice", () => {
    const rand = rng(77);
    let worn = 0, jammed = 0, errors = 0;
    for ( let n = 0; n < 3000; n++ ) {
      const quality = pick(rand, QUALITIES).key, condition = pick(rand, CONDITIONS.slice(0, 10)).key;
      const withUses = rand() < 0.6;
      const max = withUses ? between(rand, 1, 8) : 0, uses = withUses ? between(rand, 0, max) : 0, quantity = between(rand, 1, 5);
      const level = between(rand, 5, 95), difficulty = pick(rand, [0, 0, -10, 10, -30]);
      const ch = appCharacter({attr: {dex: between(rand, 20, 80)}, hpLost: rand() < 0.3 ? between(rand, 1, 6) : 0});
      ch.skills = [{n: "Mechanic", v: level, a: "Dexterity", c: "Technical"}];
      const item = {
        id: "t1", name: "Tool", qty: quantity, q: qualityName(quality), c: conditionName(condition), mass: 1, price: 1, d: "", mech: "",
        ...(withUses ? {max, uses} : {})
      };
      ch.items = [item];
      const d100 = rand() < 0.6 ? between(rand, 1, 45) : between(rand, 1, 100);
      const spec = {type: "skill", skill: "Mechanic", focus: "", item: "t1", diff: difficulty, gear: 0, sit: 0, pts: {}, manual: {d100}, apply: true};
      app.Engine.seed(() => 0.37);
      const appTarget = app.Play.target(ch, spec, {});
      const before = ch.stress;
      let out;
      try { out = app.Play.roll(ch, spec, {}); } finally { app.Engine.seed(); }

      const tool = {quantity, uses: {value: uses, max}, quality, condition};
      const error = toolError(tool);
      assert.equal(!!error, !!appTarget.error, `error, case ${n}`);
      if ( error ) { errors++; assert.ok(out.error); continue; }

      const mod = toolModifier(tool);
      const pain = ch.dmg[0] * 2;
      const total = level + attributeDM(ch.attr.Dexterity) + difficulty + mod.total - pain;
      assert.equal(total, appTarget.tn, `target number, case ${n}`);
      assert.equal(out.tn, total);

      const result = resolveRoll(total, d100, {tier: stressTier(0)});
      assert.equal(result.success, out.ok, `success, case ${n}`);
      const spent = useTool(tool);
      if ( withUses ) { assert.equal(item.uses, spent.uses, `uses, case ${n}`); assert.equal(spent.spent, item.uses === 0); }
      else assert.equal(item.qty, spent.quantity, `quantity, case ${n}`);
      const outcome = toolOutcome(result, condition);
      assert.equal(conditionName(outcome.condition), item.c, `condition, case ${n}`);
      if ( outcome.condition !== condition ) worn++;
      if ( outcome.mishap?.event === "jam" ) jammed++;
      if ( d100 !== 100 ) {
        const stress = result.success ? result.stress : outcome.stress;
        assert.equal(ch.stress, Math.max(0, Math.min(100, before + stress)), `stress, case ${n}`);
      }
    }
    assert.ok(worn > 50 && jammed > 20 && errors > 20, `the test must reach wear, jams and errors (${worn}, ${jammed}, ${errors})`);
  });

  test("a success leaves the tool's condition alone", () => {
    const result = resolveRoll(80, 40, {tier: stressTier(0)});
    assert.deepEqual(toolOutcome(result, "used"), {mishap: null, condition: "used", stress: null});
  });
});
