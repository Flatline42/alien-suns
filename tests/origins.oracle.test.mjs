/**
 * Differential tests for where a character comes from (home, family, childhood, siblings) and for reading the lines
 * of a table result, against the web companion app with the same dice. They skip themselves when the app is not on
 * this machine.
 */
import {test, describe} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {appPath, loadApp} from "./oracle/load-app.mjs";
import {rng} from "./oracle/fixtures.mjs";
import {context, ORIGINS, blankCharacter} from "../module/rules/chargen.mjs";
import {generateCharacter} from "../module/rules/generate.mjs";
import {applyEffect, countOf, rollText} from "../module/rules/effects.mjs";

const plain = value => JSON.parse(JSON.stringify(value));
const app = appPath ? loadApp() : null;
const options = {skip: app ? false : "the web companion app is not on this machine"};
const read = name => JSON.parse(fs.readFileSync(new URL(`../data/${name}.json`, import.meta.url), "utf8"));
const tables = {skills: read("skills"), aliases: read("skill-aliases"), armor: read("reference/armor"), traits: read("reference/traits"), life: read("reference/life"), names: read("names"),
  weapons: read("reference/weapons"), items: read("reference/items"), addictions: read("reference/addictions"), conditions: read("reference/conditions"),
  cards: fs.readdirSync(new URL("../data/careers/", import.meta.url)).flatMap(f => read(`careers/${f.replace(/\.json$/, "")}`).cards || []), enh: read("reference/enh")};

function dice(seed) {
  const rand = rng(seed), numbers = [];
  const make = () => { let i = 0; return sides => { while ( numbers.length <= i ) numbers.push(rand()); return Math.floor(numbers[i++] * sides) + 1; }; };
  return {ours: make(), theirs: make()};
}
const feedApp = theirs => app.Engine.seed(() => theirs(1e9) / 1e9 - 0.5 / 1e9);

describe("origins match the app", options, () => {
  test("home, family, childhood and siblings, with the same dice", () => {
    const origins = Object.keys(ORIGINS);
    const seen = {orphans: 0, siblings: 0, people: 0, fame: 0, cash: 0, station: 0, skipped: 0};
    for ( let n = 0; n < 1500; n++ ) {
      const origin = origins[n % origins.length];
      const {ours, theirs} = dice(5000 + n);
      feedApp(theirs);
      let expected;
      try { expected = app.Gen.create({name: "Test Person", origin}); } finally { app.Engine.seed(); }
      const made = generateCharacter({name: "Test Person", origin}, tables, ours);

      assert.deepEqual(made.history[0].lines, plain(expected.history[0].lines), `history, case ${n}`);

      // If a line could not be read (here or in the app), the rest is up to the player; skip the details.
      assert.equal(made.todo.some(t => t.from !== "Origins"), expected.todo.length > 0, `unread lines, case ${n}`);
      assert.deepEqual(made.attr, plain(expected.attr), `attributes, case ${n}`);
      assert.deepEqual(plain(made.skills), plain(expected.skills), `skills, case ${n}`);
      assert.deepEqual(plain(made.origin), plain(expected.origin), `origin, case ${n}`);
      for ( const key of ["fame", "heat", "cash", "debt", "stress"] ) assert.equal(made[key], expected[key], `${key}, case ${n}`);
      assert.deepEqual(plain(made.people), plain(expected.people), `people, case ${n}`);

      if ( made.origin.parents ) seen.orphans++;
      if ( made.origin.siblings.length ) seen.siblings++;
      if ( made.people.length ) seen.people++;
      if ( made.fame ) seen.fame++;
      if ( made.cash ) seen.cash++;
      if ( made.origin.world === "Station or belt habitat" ) seen.station++;
    }
    for ( const [kind, count] of Object.entries(seen) ) if ( kind !== "skipped" ) assert.ok(count > 15, `the test never reached enough "${kind}" (${count})`);
  });
});

describe("reading lines of a result matches the app", options, () => {
  /** Every line a table result gives, from the life tables and the Traits. */
  const lines = new Set();
  for ( const tableList of Object.values(tables.life) ) for ( const table of tableList ) for ( const row of table.r ) for ( const cell of row.slice(1) ) for ( const line of String(cell).split("\n") ) lines.add(line);
  for ( const trait of tables.traits ) lines.add(trait[2]);

  test("every line the ported patterns can read gives what the app gives", () => {
    let compared = 0, unread = 0;
    for ( const [i, line] of [...lines].entries() ) {
      const {ours, theirs} = dice(900 + i);
      const mine = blankCharacter("Test");
      const ctx = context(tables, ours);
      const had = JSON.stringify(mine.skills);
      const said = applyEffect(mine, line, ctx, "Test");
      if ( mine.todo.length ) { unread++; continue; }

      const expected = app.Gen.create({name: "Test", origin: "Downweller", origins: false});
      // The app's character starts with the automatic skills and Traits; use a clean one in the same state as ours.
      Object.assign(expected, plain(blankCharacter("Test")), {skills: [], items: [], history: []});
      feedApp(theirs);
      let result;
      try { result = app.Effects.apply(expected, {}, line, "Test"); } finally { app.Engine.seed(); }
      assert.deepEqual(said, plain(result), `lines for "${line}"`);
      assert.deepEqual(plain(mine.skills), plain(expected.skills), `skills for "${line}"`);
      for ( const key of ["fame", "heat", "cash", "debt", "stress"] ) assert.equal(mine[key], expected[key], `${key} for "${line}"`);
      assert.deepEqual(plain(mine.people), plain(expected.people), `people for "${line}"`);
      assert.deepEqual(mine.attr, plain(expected.attr), `attributes for "${line}"`);
      const strip = items => plain(items).map(({id, d, ...rest}) => rest);
      assert.deepEqual(strip(mine.items), strip(expected.items), `items for "${line}"`);
      for ( const key of ["assets", "awards", "injuries", "conditions", "addictions"] ) assert.deepEqual(plain(mine[key] ?? []), plain(expected[key] ?? []), `${key} for "${line}"`);
      compared++;
    }
    assert.ok(compared > 30, `the test must compare many lines (${compared} compared, ${unread} left to the player)`);
  });

  test("text rolled and counted the way the pages write them", () => {
    const {ours, theirs} = dice(1);
    feedApp(theirs);
    const expected = ["2D10", "1D6+2", "3", "1D10x100", "-1D4", "4+2"].map(t => app.Engine.dice(t, "x"));
    app.Engine.seed();
    assert.deepEqual(["2D10", "1D6+2", "3", "1D10x100", "-1D4", "4+2"].map(t => rollText(t, ours)), expected);
    assert.deepEqual(["one", "two", "a", "3", "at least 2", "", undefined].map(w => countOf(w, () => 1)), [1, 2, 1, 3, 2, 1, 1]);
  });
});
