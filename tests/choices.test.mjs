/**
 * The choices the start dialog offers for each career (Assignment, type, skill table) are honoured by the life path.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {rng} from "./oracle/fixtures.mjs";
import {context} from "../module/rules/chargen.mjs";
import {generateCharacter} from "../module/rules/generate.mjs";
import {livePath} from "../module/rules/lifepath.mjs";

const read = name => JSON.parse(fs.readFileSync(new URL(`../data/${name}.json`, import.meta.url), "utf8"));
const careers = Object.fromEntries(fs.readdirSync(new URL("../data/careers/", import.meta.url)).filter(f => f.endsWith(".json"))
  .map(f => [f.replace(/\.json$/, ""), read(`careers/${f.replace(/\.json$/, "")}`)]));
const tables = {
  skills: read("skills"), aliases: read("skill-aliases"), armor: read("reference/armor"), traits: read("reference/traits"),
  life: read("reference/life"), names: read("names"), careers, weapons: read("reference/weapons"), items: read("reference/items"),
  addictions: read("reference/addictions"), conditions: read("reference/conditions"),
  cards: Object.values(careers).flatMap(c => c.cards || []), talents: read("reference/talents"), stressors: read("reference/stressors"), enh: read("reference/enh")
};

function live(seed, plan) {
  const rand = rng(seed), d = sides => Math.floor(rand() * sides) + 1;
  const made = generateCharacter({name: "Test Person", origin: "belter"}, tables, d);
  livePath(made, {...context(tables, d), careers, talents: tables.talents, stressors: tables.stressors}, {careers: plan, university: false});
  return made;
}

let checked = 0;

test("a chosen Assignment is the one served, whatever the dice", () => {
  for ( const id of ["belters", "marines", "medical", "navy", "planetary"] ) {
    const want = careers[id].assign.length - 1;
    for ( let seed = 1; seed <= 20; seed++ ) {
      const made = live(seed, [{id, terms: 1, assign: want}]);
      const served = made.careers.find(c => c.id === id);
      if ( served ) { checked++; assert.equal(served.assign, careers[id].assign[want].name, `${id}, seed ${seed}`); }
    }
  }
  assert.ok(checked > 50, `only ${checked} cases were served`);
});

test("a chosen type is the one served", () => {
  for ( const [id, career] of Object.entries(careers).filter(([, c]) => c.subs?.length) ) {
    const want = career.subs.length - 1;
    for ( let seed = 1; seed <= 10; seed++ ) {
      const made = live(seed, [{id, terms: 1, sub: want}]);
      const served = made.careers.find(c => c.id === id);
      if ( served ) { checked++; assert.equal(served.sub, career.subs[want].name, `${id}, seed ${seed}`); }
    }
  }
  assert.ok(checked > 100, `only ${checked} cases were served`);
});

test("a chosen skill table is the one used from the second term on", () => {
  const career = careers.marines, want = 1;
  let seen = 0;
  for ( let seed = 1; seed <= 20; seed++ ) {
    const made = live(seed, [{id: "marines", terms: 3, col: want}]);
    const other = live(seed, [{id: "marines", terms: 3, col: 0}]);
    if ( made.careers.find(c => c.id === "marines")?.terms >= 2 ) { seen++; assert.notDeepEqual(made.history, other.history, `seed ${seed}`); }
  }
  assert.ok(seen > 0, "no case reached a second term");
  assert.ok(career.personal.length > want);
});

test("the life story becomes the actor's lifepath, entry by entry, with its stories", async () => {
  const {convertAppCharacter} = await import("../module/import/app-character.mjs");
  const made = JSON.parse(JSON.stringify(live(7, [{id: "marines", terms: 2}])));
  const {actor} = convertAppCharacter(made, tables.skills);
  const path = actor.system.lifepath;
  assert.equal(path.length, made.history.length);
  assert.deepEqual(path.map(e => e.title), made.history.map(h => h.t));
  assert.ok(path.some(e => e.story), "no entry kept its story");
  assert.ok(path.every(e => Array.isArray(e.lines) && e.lines.every(l => typeof l === "string")));
  assert.ok(!actor.system.notes.includes("History"), "the history should not also be in the Notes");
});
