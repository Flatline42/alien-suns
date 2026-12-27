/**
 * Differential tests for University, Incarceration, The Streets and the step after a term (a fired character musters
 * out, a convicted one goes to prison) against the web companion app with the same dice. The whole character is compared
 * after each step. The app's `muster` is told `keepIssued: true`: it hands issued gear back, which was a bug there.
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
import {finishTerm} from "../module/rules/term-end.mjs";
import {musterOut} from "../module/rules/muster.mjs";
import {studyTerm, admit, afterTerm, gettingOut} from "../module/rules/special-careers.mjs";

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

/** Every history entry and everything about the character that these steps can change. */
function compare(made, expected, where) {
  const keys = ["t", "age", "lines", "story", "life", "rank", "left", "dep", "result"];
  const pickKeys = h => Object.fromEntries(keys.filter(k => h[k] !== undefined).map(k => [k, h[k]]));
  assert.deepEqual(made.history.map(pickKeys), plain(expected.history).map(pickKeys), `history, ${where}`);
  assert.deepEqual(plain(made.career ?? null), plain(expected.career ?? null), `career record, ${where}`);
  assert.deepEqual(plain(made.careers), plain(expected.careers), `careers, ${where}`);
  for ( const key of ["skills", "talents", "attr", "bonds", "people", "injuries", "conditions", "addictions", "perks", "assets", "awards", "hardened", "todo"] ) {
    assert.deepEqual(plain(made[key] ?? []), plain(expected[key] ?? []), `${key}, ${where}`);
  }
  const strip = items => plain(items).map(({id, d, issued, ...rest}) => rest);
  assert.deepEqual(strip(made.items), strip(expected.items), `items, ${where}`);
  for ( const key of ["age", "asleep", "stress", "fame", "heat", "cash", "debt", "healthLoss", "record", "degree", "degrees", "recruitMod", "outTried", "sponsor"] ) {
    assert.equal(made[key] || 0, expected[key] || 0, `${key}, ${where}`);
  }
  assert.equal(made.degreeName || "", expected.degreeName || "", `degree name, ${where}`);
}

/** A new character in the same career in both worlds, or null if the app does not accept them. */
function start(n, id, seen) {
  const rand = rng(290000 + n);
  const {ours, theirs} = dice(250000 + n);
  feedApp(theirs);
  const expected = app.Gen.create({name: "Mara Quispe", origin: pick(rand, Object.keys(ORIGINS))});
  const made = generateCharacter({name: "Mara Quispe", origin: expected.origin.type}, tables, ours);
  const ctx = {...context(tables, ours), careers, talents: tables.talents, stressors: tables.stressors};
  if ( !app.Gen.enter(expected, id, {guarantee: true}) ) return null;
  enterCareer(made, id, ctx, {guarantee: true});
  if ( made.todo.length ) { seen.left++; return null; }
  return {expected, made, ctx};
}

describe("University, Incarceration and The Streets match the app", options, () => {
  test("a year at University, the admission roll, and graduating", () => {
    const seen = {left: 0, stages: new Set(), passed: 0, failed: 0, admitted: 0, refused: 0};
    for ( let n = 0; n < 600; n++ ) {
      try {
        const s = start(n, "university", seen);
        if ( !s ) continue;
        const {expected, made, ctx} = s;
        const stage = n % 5, where = `case ${n} (university, stage ${stage + 1})`;
        // Years already studied: the rank follows the degree reached.
        expected.career.stage = made.career.stage = stage;
        expected.career.rank = made.career.rank = [1, 2, 5, 8, 9][stage];
        if ( n % 4 === 0 ) { expected.career.honors = made.career.honors = 1; }
        const before = made.todo.length;
        app.Gen.term(expected);
        studyTerm(made, ctx);
        if ( made.todo.length > before ) { seen.left++; continue; }
        compare(made, expected, where);
        seen.stages.add(stage);
        seen[made.career.stopped ? "failed" : "passed"]++;

        const wanted = app.Gen.admit(expected), got = admit(made, ctx);
        assert.equal(got, wanted, `admitted, ${where}`);
        seen[got ? "admitted" : "refused"]++;
        compare(made, expected, `${where}, admission`);

        app.Gen.muster(expected, {keepIssued: true});
        musterOut(made, ctx);
        compare(made, expected, `${where}, graduation`);
      } finally { app.Engine.seed(); }
    }
    if ( process.env.SHOW_COVERAGE ) console.log({...seen, stages: [...seen.stages].join()});
    assert.ok(seen.passed > 50 && seen.failed > 20 && seen.stages.size === 5, JSON.stringify({...seen, stages: [...seen.stages]}));
    assert.ok(seen.admitted > 10 && seen.refused > 10, JSON.stringify(seen));
  });

  test("prison after a term, with the stretches, parole and release", () => {
    const seen = {left: 0, fired: 0, prisons: new Set(), paroled: 0, served: 0, back: 0};
    const ids = Object.keys(careers).filter(id => !["incarceration", "university", "streets"].includes(id));
    for ( let n = 0; n < 600; n++ ) {
      try {
        const s = start(n, ids[n % ids.length], seen);
        if ( !s ) continue;
        const {expected, made, ctx} = s;
        const where = `case ${n} (${ids[n % ids.length]}, prison)`;
        const heat = (n * 13) % 100;
        for ( const c of [expected, made] ) {
          c.heat = heat;
          c.career.jail = 1 + (n % 3);
          if ( n % 7 === 0 ) c.career.fired = 1;
          if ( n % 5 === 0 ) c.people.push({kind: "Ally", type: "Legal", note: "a lawyer", from: "Life Events"});
        }
        app.Gen.after(expected, {keepIssued: true});
        afterTerm(made, ctx);
        compare(made, expected, where);
        if ( made.history.some(h => /^Incarceration/.test(h.t)) ) {
          seen.prisons.add(made.careers.at(-1)?.id);
          if ( made.perks.some(p => /On Parole/.test(p.text)) ) seen.paroled++; else seen.served++;
        }
        if ( n % 7 === 0 ) seen.fired++;
        if ( made.career ) seen.back++;
      } finally { app.Engine.seed(); }
    }
    if ( process.env.SHOW_COVERAGE ) console.log({...seen, prisons: [...seen.prisons].join()});
    assert.ok(seen.paroled > 10 && seen.served > 10 && seen.fired > 10, JSON.stringify({...seen, prisons: [...seen.prisons]}));
  });

  test("The Streets: a term, the step after it and Getting Out", () => {
    const seen = {left: 0, out: 0, stay: 0, luck: 0};
    for ( let n = 0; n < 600; n++ ) {
      try {
        const s = start(n, "streets", seen);
        if ( !s ) continue;
        const {expected, made, ctx} = s;
        const where = `case ${n} (streets)`;
        const before = made.todo.length;
        app.Gen.term(expected);
        const term = runTerm(made, ctx);
        if ( made.todo.length > before ) { seen.left++; continue; }
        finishTerm(made, term, {});
        const wanted = app.Gen.after(expected), got = afterTerm(made, ctx);
        assert.equal(got, wanted, `still in a career, ${where}`);
        compare(made, expected, where);
        if ( got && made.career.id === "streets" ) {
          const out = app.Gen.gettingOut(expected), ours = gettingOut(made, ctx);
          assert.equal(ours, out, `getting out, ${where}`);
          compare(made, expected, `${where}, getting out`);
          seen[ours ? "out" : "stay"]++;
        }
      } finally { app.Engine.seed(); }
    }
    if ( process.env.SHOW_COVERAGE ) console.log(seen);
    assert.ok(seen.out > 5 && seen.stay > 20, JSON.stringify(seen));
  });
});
