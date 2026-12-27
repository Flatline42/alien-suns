/**
 * Differential tests for the start of character generation (Origin, attributes, height, Traits, starting skills) and
 * for finding skills by name, against the web companion app with the same dice. They skip themselves when the app is
 * not on this machine.
 */
import {test, describe} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {appPath, loadApp} from "./oracle/load-app.mjs";
import {rng} from "./oracle/fixtures.mjs";
import {createSkillResolver} from "../module/rules/skill-names.mjs";
import {ORIGINS, startCharacter} from "../module/rules/chargen.mjs";

const plain = value => JSON.parse(JSON.stringify(value));
const app = appPath ? loadApp() : null;
const options = {skip: app ? false : "the web companion app is not on this machine"};
const read = name => JSON.parse(fs.readFileSync(new URL(`../data/${name}.json`, import.meta.url), "utf8"));
const tables = {skills: read("skills"), aliases: read("skill-aliases"), armor: read("reference/armor"), traits: read("reference/traits")};

/** One stream of dice for the app and for us: a face comes from a number in [0, 1). */
function dice(seed) {
  const rand = rng(seed), numbers = [];
  const make = () => { let i = 0; return sides => { while ( numbers.length <= i ) numbers.push(rand()); return Math.floor(numbers[i++] * sides) + 1; }; };
  return {ours: make(), theirs: make()};
}
const feedApp = theirs => app.Engine.seed(() => theirs(1e9) / 1e9 - 0.5 / 1e9);

describe("finding skills by name matches the app", options, () => {
  test("names, aliases and variations", () => {
    const names = new Set([...tables.skills.map(s => s.n), ...Object.keys(tables.aliases), ...Object.values(tables.aliases).filter(Boolean)]);
    for ( const s of tables.skills ) {
      names.add(`${s.n} skill`); names.add(`${s.n} Training`); names.add(s.n.toUpperCase());
      names.add(`${s.n.replace(/\s*\(.*$/, "")} (Something Specific)`);
      names.add(`${s.n.replace(/\s*\(.*$/, "")}: Select`);
    }
    for ( const extra of ["Martial Arts", "Martial Arts (Karate)", "Cybernetics: Hardware / Wetware", "Nonsense Words", "", "Language (Spanish)", "Survival (Arctic)", "Select Skill", "Weapon Training"] ) names.add(extra);
    let found = 0;
    for ( const [i, name] of [...names].entries() ) {
      const {ours, theirs} = dice(i);
      feedApp(theirs);
      let expected;
      try { expected = app.Effects.skill(name); } finally { app.Engine.seed(); }
      const resolve = createSkillResolver(tables.skills, tables.aliases, (list) => list[ours(list.length) - 1]);
      const got = resolve(name);
      assert.equal(got?.skill?.n ?? null, expected?.s?.n ?? null, `skill for "${name}"`);
      assert.equal(got?.focus ?? null, expected?.f ?? null, `focus for "${name}"`);
      assert.equal(got?.also?.n ?? null, expected?.and?.n ?? null, `second skill for "${name}"`);
      if ( got ) found++;
    }
    assert.ok(found > 400, `the test must find many skills (${found})`);
  });
});

describe("the start of a character matches the app", options, () => {
  test("attributes, height, Traits, skills and clothes, with the same dice", () => {
    const origins = Object.keys(ORIGINS);
    const seen = {gains: 0, bonuses: 0, repeats: 0};
    for ( let n = 0; n < 600; n++ ) {
      const origin = origins[n % origins.length];
      const {ours, theirs} = dice(1000 + n);
      feedApp(theirs);
      let expected;
      try { expected = app.Gen.create({name: "Test Person", origin, origins: false}); } finally { app.Engine.seed(); }
      const made = startCharacter({name: "Test Person", origin}, tables, ours);

      assert.deepEqual(made.attr, plain(expected.attr), `attributes, case ${n}`);
      assert.equal(made.height, expected.height, `height, case ${n}`);
      assert.equal(made.age, expected.age);
      assert.equal(made.belter, expected.belter);
      assert.deepEqual(made.traits, plain(expected.traits), `traits, case ${n}`);
      assert.deepEqual(made.skills.map(s => [s.n, s.v, s.a, s.c, s.f ?? null, s.enh ?? null]), plain(expected.skills.map(s => [s.n, s.v, s.a, s.c, s.f ?? null, s.enh ?? null])), `skills, case ${n}`);
      assert.deepEqual(made.items.map(i => [i.name, i.q, i.c, i.worn, i.stored, i.armor.ar, i.armor.cl]), plain(expected.items.map(i => [i.name, i.q, i.c, i.worn, i.stored, i.armor.ar, i.armor.cl])), `clothes, case ${n}`);
      assert.deepEqual(made.history[0].lines, plain(expected.history[0].lines.filter(Boolean)), `history, case ${n}`);
      assert.deepEqual(plain(made.history[0].t), expected.history[0].t);

      seen.gains += made.history[0].lines.filter(l => /\d+%$/.test(l)).length;
      seen.bonuses += made.history[0].lines.filter(l => /^(Intuition|Intellect|Conviction|Awareness) \+/.test(l)).length;
    }
    assert.ok(seen.gains > 100 && seen.bonuses > 20, `the test must reach trait skills and bonuses (${JSON.stringify(seen)})`);
  });
});
