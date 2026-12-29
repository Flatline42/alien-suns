/**
 * Differential tests for a whole career term (skills, Contract Deployment, result, life event, Advancement, aging and
 * closing the term) against the web companion app with the same dice. Compared: the history entry, the career record, and
 * the character's skills, attributes, people, gear and numbers. A case where the effect reader leaves a line for the
 * player (it goes on the todo list) is left out; the app does it.
 */
import {test, describe} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {appPath, loadApp} from "./oracle/load-app.mjs";
import {pick, rng} from "./oracle/fixtures.mjs";
import {ORIGINS, context} from "../module/rules/chargen.mjs";
import {generateCharacter} from "../module/rules/generate.mjs";
import {enterCareer} from "../module/rules/career.mjs";
import {runTerm} from "../module/rules/term.mjs";
import {musterOut} from "../module/rules/muster.mjs";
import {finishTerm} from "../module/rules/term-end.mjs";

const plain = value => JSON.parse(JSON.stringify(value));
const app = appPath ? loadApp() : null;
const options = {skip: app ? false : "the web companion app is not on this machine"};
const read = name => JSON.parse(fs.readFileSync(new URL(`../data/${name}.json`, import.meta.url), "utf8"));
const careers = Object.fromEntries(fs.readdirSync(new URL("../data/careers/", import.meta.url)).filter(f => f.endsWith(".json"))
  .map(f => [f.replace(/\.json$/, ""), read(`careers/${f.replace(/\.json$/, "")}`)]));
const tables = {
  skills: read("skills"), aliases: read("skill-aliases"), armor: read("reference/armor"), traits: read("reference/traits"),
  life: read("reference/life"), names: read("names"), careers, weapons: read("reference/weapons"), items: read("reference/items"),
  addictions: read("reference/addictions"), conditions: read("reference/conditions"),
  cards: Object.values(careers).flatMap(c => c.cards || []), talents: read("reference/talents"), stressors: read("reference/stressors"), enh: read("reference/enh")
};

function dice(seed) {
  const rand = rng(seed), numbers = [];
  const make = () => { let i = 0; return sides => { while ( numbers.length <= i ) numbers.push(rand()); return Math.floor(numbers[i++] * sides) + 1; }; };
  return {ours: make(), theirs: make()};
}
const feedApp = theirs => app.Engine.seed(() => theirs(1e9) / 1e9 - 0.5 / 1e9);
const OWN_TERMS = ["incarceration", "university"];

/** The history entry, the career record and everything about the character that a term can change. */
function compare(made, expected, where) {
  const their = plain(expected.history.at(-1)), mine = made.history.at(-1);
  assert.equal(mine.t, their.t, `title, ${where}`);
  assert.deepEqual(mine.lines, their.lines, `lines, ${where}`);
  for ( const key of ["dep", "story", "result", "life", "age", "rank"] ) assert.equal(mine[key], their[key], `${key}, ${where}`);
  assert.deepEqual(plain(made.career), plain(expected.career), `career record, ${where}`);
  for ( const key of ["skills", "talents", "attr", "bonds", "people", "injuries", "conditions", "addictions", "perks", "assets", "awards", "hardened", "todo"] ) {
    assert.deepEqual(plain(made[key] ?? []), plain(expected[key] ?? []), `${key}, ${where}`);
  }
  const strip = items => plain(items).map(({id, d, issued, ...rest}) => rest);
  assert.deepEqual(strip(made.items), strip(expected.items), `items, ${where}`);
  for ( const key of ["age", "asleep", "stress", "fame", "heat", "cash", "debt", "healthLoss", "record"] ) assert.equal(made[key] || 0, expected[key] || 0, `${key}, ${where}`);
}

describe("a career term matches the app", options, () => {
  test("skills, deployment and result, with the same dice", () => {
    const ids = Object.keys(careers).filter(id => !OWN_TERMS.includes(id)), origins = Object.keys(ORIGINS);
    const seen = {first: 0, later: 0, left: 0, careers: new Set(), groups: 0, old: 0, learned: 0, aging: 0, advanced: 0, ocs: 0, promoted: 0, cryo: 0, apart: 0, broken: 0, mustered: 0, cash: 0, material: 0, results: new Set(), events: new Set()};
    for ( let n = 0; n < 1500; n++ ) {
      const rand = rng(190000 + n);
      const id = ids[n % ids.length];
      const {ours, theirs} = dice(150000 + n);
      feedApp(theirs);
      try {
        const expected = app.Gen.create({name: "Mara Quispe", origin: pick(rand, origins)});
        const made = generateCharacter({name: "Mara Quispe", origin: expected.origin.type}, tables, ours);
        const ctx = {...context(tables, ours), careers, talents: tables.talents, stressors: tables.stressors};
        if ( !app.Gen.enter(expected, id, {guarantee: true}) ) continue;
        enterCareer(made, id, ctx, {guarantee: true});
        if ( made.todo.length ) { seen.left++; continue; }

        // Terms already served, so that the later-term branch is reached without the app's later steps.
        const served = n % 2 ? 1 + (n % 4) : 0;
        expected.career.terms = made.career.terms = served;
        // Older, and further up the ranks, so that Aging, Officer Candidate School and promotion are reached.
        if ( n % 5 === 0 ) { expected.age += 25; made.age += 25; }
        const rank = Math.min(careers[id].ranks[made.career.ladder].rows.length, 1 + (n % 7));
        if ( n % 3 === 0 ) expected.career.rank = made.career.rank = rank;
        const before = made.todo.length;
        const where = `case ${n} (${id}, term ${served + 1})`;
        app.Gen.term(expected);
        const done = runTerm(made, ctx);
        if ( made.todo.length > before ) { seen.left++; continue; }
        seen.events.add(done.entry.life.slice(0, 12));

        finishTerm(made, done);
        compare(made, expected, where);

        // Then the character leaves the career. The app hands issued gear back; that was a bug there, so it is kept.
        const take = [undefined, "cash", "material"][n % 3];
        app.Gen.muster(expected, {keepIssued: true, take});
        musterOut(made, ctx, {take});
        compare(made, expected, `${where}, mustering out`);
        seen.mustered++;
        for ( const x of made.history.at(-1).lines ) if ( /^Benefit \d+, cash/.test(x) ) seen.cash++; else if ( /^Benefit \d+: /.test(x) ) seen.material++;

        const mine = done.entry;
        seen[served ? "later" : "first"]++;
        seen.careers.add(id);
        if ( careers[id].deployGroups ) seen.groups++;
        if ( careers[id].oldStyle ) seen.old++;
        if ( mine.lines.some(l => /^Learned the hard way/.test(l)) ) seen.learned++;
        if ( mine.result ) seen.results.add(mine.result);
        const text = mine.lines.join("\n");
        for ( const [key, pattern] of [["aging", /^Aging: /m], ["advanced", /^Advancement: .*success/m], ["ocs", /^Officer Candidate School.*commissioned/m], ["promoted", /^Promoted/m], ["cryo", /^Left Behind/m], ["apart", /^Time apart/m], ["broken", /^Bond broken/m]] ) if ( pattern.test(text) ) seen[key]++;
      } finally { app.Engine.seed(); }
    }
    if ( process.env.SHOW_COVERAGE ) console.log({...seen, careers: [...seen.careers].sort().join(","), results: [...seen.results].join("|"), events: [...seen.events].join("|")});
    assert.ok(seen.first > 100 && seen.later > 100, JSON.stringify({...seen, careers: seen.careers.size, results: seen.results.size}));
    assert.ok(seen.cash > 20 && seen.material > 20, `benefits: ${seen.cash} cash, ${seen.material} material`);
    assert.ok(seen.learned > 20, `learned: ${seen.learned}`);
    for ( const key of ["aging", "advanced", "ocs", "promoted", "apart"] ) assert.ok(seen[key] > 0, `${key}: ${seen[key]}`);
  });
});
