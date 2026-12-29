/**
 * Differential tests for entering a career (Recruitment, Assignment, starting Rank, automatic skills, hardening and
 * Talent) against the web companion app with the same dice. They skip themselves when the app is not on this machine.
 *
 * Compared: the career record, skills, Talents, hardening, gear (items and ammunition, apart from the description text),
 * age, stress, fame, credits and the history lines. A case where the starting rank's bonus has a line the effect reader
 * cannot read yet is left out (it goes on the character's todo list; the app does it).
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
  life: read("reference/life"), names: read("names"), careers, weapons: read("reference/weapons"), items: read("reference/items"), addictions: read("reference/addictions"), conditions: read("reference/conditions"),
  cards: Object.values(careers).flatMap(c => c.cards || []), talents: read("reference/talents"), stressors: read("reference/stressors"), enh: read("reference/enh")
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
    const seen = {accepted: 0, refused: 0, careers: new Set(), talents: 0, hardened: 0, gear: 0, guns: 0, armor: 0, cards: 0, uses: 0, unread: 0, bonus: 0, college: 0, prior: 0};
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
        // A rank bonus the effect reader cannot read yet is left to the player; the app does it. Those cases cannot match.
        if ( made.todo.some(t => /, Rank \d+$/.test(t.from)) ) { seen.unread++; continue; }
        const entry = made.history.at(-1), their = plain(expected.history.at(-1));
        assert.equal(entry.t, their.t, `history title, ${where}`);
        assert.equal(entry.age, their.age, `history age, ${where}`);
        assert.deepEqual(entry.lines, their.lines, `history lines, ${where}`);
        assert.deepEqual(plain(made.career ?? null), plain(expected.career ?? null), `career record, ${where}`);
        assert.deepEqual(plain(made.skills), plain(expected.skills), `skills, ${where}`);
        assert.deepEqual(plain(made.talents), plain(expected.talents), `talents, ${where}`);
        // The app marks issued gear so that it can take it back at Mustering Out, which was a bug there: we keep it.
        const strip = items => plain(items).map(({id, d, issued, ...rest}) => rest);
        assert.deepEqual(strip(made.items), strip(expected.items), `items, ${where}`);
        assert.deepEqual(plain(made.ammo), plain(expected.ammo), `ammunition, ${where}`);
        assert.deepEqual(plain(made.hardened), plain(expected.hardened), `hardened, ${where}`);
        for ( const key of ["age", "stress", "fame", "heat", "cash", "debt", "adult", "outTried", "recruitMod"] ) assert.equal(made[key], expected[key], `${key}, ${where}`);
        assert.deepEqual(made.attr, plain(expected.attr), `attributes, ${where}`);

        if ( made.career && made.career.rank > 1 ) seen.bonus++;
        seen[result.ours ? "accepted" : "refused"]++;
        if ( result.ours ) seen.careers.add(id);
        if ( made.items.length > 2 ) seen.gear++;
        if ( Object.keys(made.ammo).length ) seen.guns++;
        if ( made.items.some(i => i.armor && i.worn && i.armor.cl !== "I") ) seen.armor++;
        if ( made.items.some(i => !i.armor && !i.w && i.mech) ) seen.cards++;
        if ( made.items.some(i => i.max) ) seen.uses++;
        if ( made.talents.length ) seen.talents++;
        if ( made.hardened.length ) seen.hardened++;
        if ( made.degree ) seen.college++;
        if ( made.careers.length ) seen.prior++;
      } finally { app.Engine.seed(); }
    }
    if ( process.env.SHOW_COVERAGE ) console.log({...seen, careers: [...seen.careers].sort().join(",")});
    for ( const k of ["gear", "guns", "armor", "cards", "uses"] ) assert.ok(seen[k] > 20, `the test never reached enough "${k}" (${seen[k]})`);
    assert.ok(seen.accepted > 300 && seen.refused > 30, JSON.stringify({...seen, careers: seen.careers.size}));
    assert.ok(seen.careers.size >= ids.length - 2, `careers entered: ${seen.careers.size} of ${ids.length}`);
  });
});
