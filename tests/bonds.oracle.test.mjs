/**
 * Differential tests for names and the starting Bonds, against the web companion app with the same dice. They skip
 * themselves when the app is not on this machine.
 */
import {test, describe} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {appPath, loadApp} from "./oracle/load-app.mjs";
import {rng} from "./oracle/fixtures.mjs";
import {ORIGINS} from "../module/rules/chargen.mjs";
import {generateCharacter} from "../module/rules/generate.mjs";

const plain = value => JSON.parse(JSON.stringify(value));
const app = appPath ? loadApp() : null;
const options = {skip: app ? false : "the web companion app is not on this machine"};
const read = name => JSON.parse(fs.readFileSync(new URL(`../data/${name}.json`, import.meta.url), "utf8"));
const tables = {skills: read("skills"), aliases: read("skill-aliases"), armor: read("reference/armor"), traits: read("reference/traits"), life: read("reference/life"), names: read("names")};

function dice(seed) {
  const rand = rng(seed), numbers = [];
  const make = () => { let i = 0; return sides => { while ( numbers.length <= i ) numbers.push(rand()); return Math.floor(numbers[i++] * sides) + 1; }; };
  return {ours: make(), theirs: make()};
}
const feedApp = theirs => app.Engine.seed(() => theirs(1e9) / 1e9 - 0.5 / 1e9);

describe("a whole start of a character matches the app", options, () => {
  test("name, Origin, attributes, family and starting Bonds, with the same dice", () => {
    const origins = Object.keys(ORIGINS);
    const seen = {bonds: 0, parents: 0, half: 0, dead: 0, named: 0, unnamed: 0, randomOrigin: 0};
    for ( let n = 0; n < 1500; n++ ) {
      const named = n % 3 !== 0, chosen = n % 2 === 0;
      const options = {name: named ? "Mara Quispe" : "", origin: chosen ? origins[n % origins.length] : ""};
      const {ours, theirs} = dice(20000 + n);
      feedApp(theirs);
      let expected;
      try { expected = app.Gen.create({name: options.name, origin: options.origin}); } finally { app.Engine.seed(); }
      const made = generateCharacter(options, tables, ours);

      assert.equal(made.name, expected.name, `name, case ${n}`);
      assert.equal(made.kin, expected.kin, `background, case ${n}`);
      assert.deepEqual(made.history[0].lines, plain(expected.history[0].lines), `history, case ${n}`);
      assert.deepEqual(made.attr, plain(expected.attr), `attributes, case ${n}`);
      assert.deepEqual(plain(made.skills), plain(expected.skills), `skills, case ${n}`);
      assert.deepEqual(plain(made.bonds), plain(expected.bonds), `bonds, case ${n}`);
      assert.deepEqual(plain(made.origin), plain(expected.origin), `origin, case ${n}`);
      assert.deepEqual(plain(made.people), plain(expected.people), `people, case ${n}`);
      for ( const key of ["fame", "heat", "cash", "debt", "stress", "height", "belter"] ) assert.equal(made[key], expected[key], `${key}, case ${n}`);
      assert.equal(made.todo.some(t => t.from !== "Origins"), expected.todo.length > 0, `unread lines, case ${n}`);

      seen.bonds += made.bonds.length;
      if ( made.bonds.some(b => /Parent|Mother|Father/.test(b.who)) ) seen.parents++;
      if ( made.bonds.some(b => b.half) ) seen.half++;
      if ( made.bonds.some(b => b.gone) ) seen.dead++;
      if ( named ) seen.named++; else seen.unnamed++;
      if ( !chosen ) seen.randomOrigin++;
    }
    for ( const [kind, count] of Object.entries(seen) ) assert.ok(count > 20, `the test never reached enough "${kind}" (${count})`);
  });
});
