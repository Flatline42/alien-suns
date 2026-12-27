/**
* Differential tests for a career term up to its life event (skills, Contract Deployment, result, life event) against the web companion app
 * with the same dice. The app's term goes on to a life event, Advancement and aging, which are not ported yet, so only
 * the history lines before "Life event:" are compared, with the deployment, result and story. A case where the
 * effect reader leaves a line for the player (it goes on the todo list) is left out; the app does it.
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
  cards: Object.values(careers).flatMap(c => c.cards || []), talents: read("reference/talents"), stressors: read("reference/stressors")
};

function dice(seed) {
  const rand = rng(seed), numbers = [];
  const make = () => { let i = 0; return sides => { while ( numbers.length <= i ) numbers.push(rand()); return Math.floor(numbers[i++] * sides) + 1; }; };
  return {ours: make(), theirs: make()};
}
const feedApp = theirs => app.Engine.seed(() => theirs(1e9) / 1e9 - 0.5 / 1e9);
const OWN_TERMS = ["incarceration", "university"];

describe("a career term matches the app", options, () => {
  test("skills, deployment and result, with the same dice", () => {
    const ids = Object.keys(careers).filter(id => !OWN_TERMS.includes(id)), origins = Object.keys(ORIGINS);
    const seen = {first: 0, later: 0, left: 0, careers: new Set(), groups: 0, old: 0, learned: 0, results: new Set(), events: new Set()};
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
        const before = made.todo.length;
        const where = `case ${n} (${id}, term ${served + 1})`;
        app.Gen.term(expected);
        const done = runTerm(made, ctx);
        if ( made.todo.length > before ) { seen.left++; continue; }
        seen.events.add(plain(done.entry.life).slice(0, 12));

        const their = plain(expected.history.at(-1)), mine = made.history.at(-1);
        // The app goes on to Advancement, aging and closing the term; the lines are compared as far as ours go.
        const cut = mine.lines.length;
        assert.ok(their.lines.some(l => /^Life event: /.test(l)), `no life event line in the app's term, ${where}`);
        assert.equal(mine.t, their.t, `title, ${where}`);
        assert.deepEqual(mine.lines, their.lines.slice(0, cut), `lines, ${where}`);
        assert.equal(mine.dep, their.dep, `deployment, ${where}`);
        assert.equal(mine.story, their.story, `story, ${where}`);
        assert.equal(mine.result, their.result, `result, ${where}`);
        assert.equal(mine.life, their.life, `life event, ${where}`);
        // People, unless Advancement went on to promote the character (a rank can bring people of its own) or a long run
        // left someone behind. Bonds are not compared: closing the term lowers their scores.
        if ( !their.lines.slice(cut).some(l => /Promoted|Demoted|Left Behind/.test(l)) ) assert.deepEqual(plain(made.people), plain(expected.people), `people, ${where}`);
        assert.equal(made.career.terms, expected.career.terms, `terms, ${where}`);
        assert.ok(done, where);

        seen[served ? "later" : "first"]++;
        seen.careers.add(id);
        if ( careers[id].deployGroups ) seen.groups++;
        if ( careers[id].oldStyle ) seen.old++;
        if ( mine.lines.some(l => /^Learned the hard way/.test(l)) ) seen.learned++;
        if ( mine.result ) seen.results.add(mine.result);
      } finally { app.Engine.seed(); }
    }
    if ( process.env.SHOW_COVERAGE ) console.log({...seen, careers: [...seen.careers].sort().join(","), results: [...seen.results].join("|"), events: [...seen.events].join("|")});
    assert.ok(seen.first > 100 && seen.later > 100, JSON.stringify({...seen, careers: seen.careers.size, results: seen.results.size}));
    assert.ok(seen.learned > 20, `learned: ${seen.learned}`);
  });
});
