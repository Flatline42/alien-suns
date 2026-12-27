/**
 * Differential tests for what stress does: Breaks, Conditions, Addictions and Composure saves, against the web
 * companion app with the same dice. They skip themselves when the app is not on this machine.
 */
import {test, describe} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {appPath, loadApp} from "./oracle/load-app.mjs";
import {appCharacter, between, pick, rng} from "./oracle/fixtures.mjs";
import {attributeDM, resolveRoll} from "../module/rolls/engine.mjs";
import {applyEvents, breakOutcome, composureCost, triggerKey} from "../module/rules/stress.mjs";

const plain = value => JSON.parse(JSON.stringify(value));
const app = appPath ? loadApp() : null;
const options = {skip: app ? false : "the web companion app is not on this machine"};
const reference = name => JSON.parse(fs.readFileSync(new URL(`../data/reference/${name}.json`, import.meta.url), "utf8"));
const tables = {breaks: reference("breaks"), catas: reference("catas"), conditions: reference("conditions"), addictions: reference("addictions")};
const stressors = reference("stressors");

/** A stream of dice: the app and our rules each get the same one. Faces come from a number in [0, 1). */
function dice(seed) {
  const rand = rng(seed);
  const numbers = [];
  const make = () => { let i = 0; return sides => { while ( numbers.length <= i ) numbers.push(rand()); return Math.floor(numbers[i++] * sides) + 1; }; };
  return {ours: make(), theirs: make()};
}

/** A character with some Conditions and Addictions already, in the app's shape and ours. */
function mind(rand) {
  const conditions = [], addictions = [];
  for ( const row of tables.conditions.slice(0, 9) ) {
    if ( rand() < 0.2 ) conditions.push({name: row.c[0], form: pick(rand, ["Minor", "Serious"])});
  }
  for ( const c of conditions ) c.effect = tables.conditions.find(r => r.c[0] === c.name).c[c.form === "Minor" ? 1 : 2];
  for ( const row of tables.addictions ) {
    if ( rand() < 0.15 ) addictions.push({name: row.c[0], cat: between(rand, 1, 3), cap: Number(/\d/.exec(row.c[3])[0]), potency: row.c[2], withdrawal: row.c[4], cost: row.c[5]});
  }
  return {conditions, addictions, empathy: between(rand, 5, 90), conviction: between(rand, 5, 90)};
}

describe("breaks and conditions match the app", options, () => {
  test("a Break of any size, from any starting mind, with the same dice", () => {
    const rand = rng(11);
    const seen = new Set();
    for ( let n = 0; n < 3000; n++ ) {
      const state = mind(rand);
      const count = pick(rand, [1, 1, 1, 2, 2, 3, 3, 4, 5, "breakingPoint"]);
      const ch = appCharacter();
      ch.stress = 0;
      ch.conditions = state.conditions.map(c => ({n: c.name, f: c.form, e: c.effect}));
      ch.addictions = state.addictions.map(a => ({n: a.name, cat: a.cat, cap: a.cap, pot: a.potency, wd: a.withdrawal, cost: a.cost}));
      ch.attr.Empathy = state.empathy; ch.attr.Conviction = state.conviction;
      const {ours, theirs} = dice(n);

      app.Engine.seed(() => theirs(1e9) / 1e9 - 0.5 / 1e9);
      const text = [];
      try { app.Play.fallout(ch, count === "breakingPoint" ? "cond" : count, text); } finally { app.Engine.seed(); }
      const result = breakOutcome(count, state, tables, ours);

      // The events alone are enough to make the same changes later, when the player presses Apply.
      assert.deepEqual(plain(applyEvents(state, result.events)), plain(result.state), `events replayed, case ${n}`);
      assert.deepEqual(result.state.conditions.map(c => [c.name, c.form, c.effect]), ch.conditions.map(c => [c.n, c.f, c.e]), `conditions, case ${n}`);
      assert.deepEqual(result.state.addictions.map(a => [a.name, a.cat, a.cap]), ch.addictions.map(a => [a.n, a.cat, a.cap]), `addictions, case ${n}`);
      assert.equal(result.state.empathy, ch.attr.Empathy, `empathy, case ${n}`);
      assert.equal(result.state.conviction, ch.attr.Conviction, `conviction, case ${n}`);
      // The Hold's Stress is added by the app straight away; we hand it back to be applied.
      assert.equal(result.stressGain, ch.stress, `stress, case ${n}`);
      const reaction = result.events.find(e => e.type === "reaction");
      if ( reaction ) assert.ok(text.some(line => line.startsWith(`Break Reaction ${reaction.roll}: ${reaction.name}.`)), `reaction, case ${n}`);
      const cat = result.events.find(e => e.type === "catastrophic");
      if ( cat ) assert.ok(text.some(line => line === `Catastrophic Response ${cat.roll}: ${cat.name}. ${cat.text}`), `catastrophic, case ${n}: ${cat.text}`);
      if ( reaction?.rounds ) assert.ok(text.some(line => line.includes(`It lasts ${reaction.rounds} round`)), `rounds, case ${n}`);
      for ( const e of result.events ) seen.add(e.type + (e.status ? `:${e.status}` : ""));
    }
    for ( const kind of ["reaction", "catastrophic", "breakingPoint", "condition:new", "condition:worse", "condition:passes", "addiction:new", "addiction:rises", "numbing", "depression"] ) {
      assert.ok(seen.has(kind), `the test never reached ${kind}`);
    }
  });
});

describe("Composure saves match the app", options, () => {
  test("target number, the stress taken, hardening and the three-saves rule, with the same dice", () => {
    const rand = rng(31);
    let low = 0, counted = 0, breaks = 0;
    for ( let n = 0; n < 3000; n++ ) {
      const index = between(rand, 0, stressors.length - 1), trigger = stressors[index];
      const hardened = rand() < 0.25 ? [pick(rand, [trigger.g, `${trigger.g}: ${trigger.n}`, "Other"])] : [];
      const saved = rand() < 0.3 ? between(rand, 0, 4) : 0;
      const composure = between(rand, 15, 90), difficulty = pick(rand, [0, 0, -10, 10, -30]);
      const ch = appCharacter({attr: {comp: composure}, hpLost: rand() < 0.3 ? between(rand, 1, 6) : 0});
      app.Engine.seed(() => 0.5);
      ch.hardened = [...hardened]; ch.saves = saved ? {[triggerKey(trigger)]: saved} : {};
      const d100 = rand() < 0.7 ? between(rand, 1, 100) : pick(rand, [1, 100]);
      const spec = {type: "save", trigger: index, diff: difficulty, gear: 0, sit: 0, pts: {}, manual: {d100}, apply: true};
      const {ours, theirs} = dice(n);
      app.Engine.seed(() => theirs(1e9) / 1e9 - 0.5 / 1e9);
      let out;
      try { out = app.Play.roll(ch, spec, {}); } finally { app.Engine.seed(); }

      const total = composure + attributeDM(composure) + difficulty - ch.dmg[0] * 2;
      assert.equal(out.tn, total, `target number, case ${n}`);
      const result = resolveRoll(total, d100);
      assert.equal(result.success, out.ok, `success, case ${n}`);
      const cost = composureCost(trigger, {success: result.success, hardened, saved}, ours);
      const stressLine = out.lines.find(l => l.startsWith("Stress taken"));
      assert.ok(stressLine.startsWith(`Stress taken: ${cost.amount}`), `amount, case ${n}: ${stressLine}`);
      assert.equal(out.lines.some(l => /^Hardened/.test(l)), cost.hardened, `hardened, case ${n}`);
      assert.equal(out.lines.some(l => /^Saved against three times/.test(l)), cost.tolerant, `tolerant, case ${n}`);
      assert.equal(ch.saves[triggerKey(trigger)] ?? 0, saved + (cost.countSave ? 1 : 0), `saves counted, case ${n}`);
      if ( result.break.count ) breaks++;
      else assert.equal(ch.stress, cost.stress, `stress, case ${n}`);
      if ( cost.hardened || cost.tolerant ) low++;
      if ( cost.countSave ) counted++;
    }
    assert.ok(low > 100 && counted > 100 && breaks > 20, `the test must reach hardening, counted saves and Breaks (${low}, ${counted}, ${breaks})`);
  });
});
