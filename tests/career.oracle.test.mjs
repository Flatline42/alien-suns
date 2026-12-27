/**
 * Differential tests for entering a career (Recruitment, Assignment, starting Rank, automatic skills, hardening and
 * Talent) against the web companion app with the same dice. They skip themselves when the app is not on this machine.
 *
 * The app's gear parser is not ported yet, so the app is told there is no gear to find (`findRef` and `addItem` return
 * nothing). What is compared is everything else: the career record, skills, Talents, hardening, age, stress, fame,
 * credits and the history lines. The bonuses of the starting rank are taken out of the app's careers for the test.
 */
import {test, describe} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {appPath, loadApp} from "./oracle/load-app.mjs";
import {between, pick, rng} from "./oracle/fixtures.mjs";
import {ORIGINS, context} from "../module/rules/chargen.mjs";
import {generateCharacter} from "../module/rules/generate.mjs";
import {enterCareer} from "../module/rules/career.mjs";

const plain = value => JSON.parse(JSON.stringify(value));
const app = appPath ? loadApp() : null;
const options = {skip: app ? false : "the web companion app is not on this machine"};
const read = name => JSON.parse(fs.readFileSync(new URL(`../data/${name}.json`, import.meta.url), "utf8"));
const careers = Object.fromEntries(fs.readdirSync(new URL("../data/careers/", import.meta.url)).filter(f => f.endsWith(".json"))
  .map(f => [f.replace(/\.json$/, ""), read(`careers/${f.replace(/\.json$/, "")}`)]));
const tables = {
  skills: read("skills"), aliases: read("skill-aliases"), armor: read("reference/armor"), traits: read("reference/traits"),
  life: read("reference/life"), names: read("names"), careers, talents: read("reference/talents"), stressors: read("reference/stressors")
};

function dice(seed) {
  const rand = rng(seed), numbers = [];
  const make = () => { let i = 0; return sides => { while ( numbers.length <= i ) numbers.push(rand()); return Math.floor(numbers[i++] * sides) + 1; }; };
  return {ours: make(), theirs: make()};
}
const feedApp = theirs => app.Engine.seed(() => theirs(1e9) / 1e9 - 0.5 / 1e9);

describe("entering a career matches the app", options, () => {
  test("recruitment, assignment, rank, automatic skills, hardening and Talent, with the same dice", () => {
    const ids = Object.keys(careers), origins = Object.keys(ORIGINS);
    app.Effects.findRef = () => null;
    app.Effects.addItem = () => null;
    // The bonuses of the starting rank are not ported yet: take them out of the app's careers.
    for ( const career of Object.values(app.careers) ) for ( const ladder of career.ranks ) {
      ladder.auto = "";
      for ( const row of ladder.rows ) row.bonus = ["N/A"];
    }
    const seen = {accepted: 0, refused: 0, careers: new Set(), talents: 0, hardened: 0, college: 0, prior: 0};
    for ( let n = 0; n < 1200; n++ ) {
      const rand = rng(90000 + n);
      const id = ids[n % ids.length];
      const {ours, theirs} = dice(50000 + n);
      feedApp(theirs);
      let expected, result;
      try {
        expected = app.Gen.create({name: "Mara Quispe", origin: pick(rand, origins)});
        const made = generateCharacter({name: "Mara Quispe", origin: expected.origin.type}, tables, ours);
        // Some history, so that the DMs and the starting rank have something to read.
        for ( const c of [expected, made] ) {
          c.degree = n % 4 === 0 ? 2 : 0;
          if ( n % 3 === 0 ) c.careers = [{id: ["navy", "belters", "colonials", "marines"][n % 4], terms: 1 + (n % 3), left: n % 2 ? "Unacceptable" : "Honorable"}];
          c.fame = n % 5 === 0 ? 12 : c.fame;
        }
        const o = n % 7 === 0 ? {guarantee: true} : {};
        result = {theirs: app.Gen.enter(expected, id, o)};
        const ctx = {...context(tables, ours), careers, talents: tables.talents, stressors: tables.stressors};
        result.ours = enterCareer(made, id, ctx, o);
        assert.equal(result.ours, result.theirs, `accepted, case ${n} (${id})`);

        const where = `case ${n} (${id})`;
        const entry = made.history.at(-1), their = plain(expected.history.at(-1));
        assert.equal(entry.t, their.t, `history title, ${where}`);
        assert.equal(entry.age, their.age, `history age, ${where}`);
        assert.deepEqual(entry.lines, their.lines, `history lines, ${where}`);
        assert.deepEqual(plain(made.career ?? null), plain(expected.career ?? null), `career record, ${where}`);
        assert.deepEqual(plain(made.skills), plain(expected.skills), `skills, ${where}`);
        assert.deepEqual(plain(made.talents), plain(expected.talents), `talents, ${where}`);
        assert.deepEqual(plain(made.hardened), plain(expected.hardened), `hardened, ${where}`);
        for ( const key of ["age", "stress", "fame", "heat", "cash", "debt", "adult", "outTried", "recruitMod"] ) assert.equal(made[key], expected[key], `${key}, ${where}`);
        assert.deepEqual(made.attr, plain(expected.attr), `attributes, ${where}`);

        seen[result.ours ? "accepted" : "refused"]++;
        if ( result.ours ) seen.careers.add(id);
        if ( made.talents.length ) seen.talents++;
        if ( made.hardened.length ) seen.hardened++;
        if ( made.degree ) seen.college++;
        if ( made.careers.length ) seen.prior++;
      } finally { app.Engine.seed(); }
    }
    assert.ok(seen.accepted > 300 && seen.refused > 30, JSON.stringify({...seen, careers: seen.careers.size}));
    assert.ok(seen.careers.size >= ids.length - 2, `careers entered: ${seen.careers.size} of ${ids.length}`);
  });
});
