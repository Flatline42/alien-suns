import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createTape, enter} from "../module/rules/tape.mjs";
import {runStep, STEPS, lifeContext} from "../module/rules/steps.mjs";
import {rng} from "./oracle/fixtures.mjs";

const read = name => JSON.parse(fs.readFileSync(new URL(`../data/${name}.json`, import.meta.url), "utf8"));
const careers = Object.fromEntries(fs.readdirSync(new URL("../data/careers/", import.meta.url)).filter(f => f.endsWith(".json")).map(f => [f.replace(/\.json$/, ""), read(`careers/${f.replace(/\.json$/, "")}`)]));
const tables = {
  skills: read("skills"), aliases: read("skill-aliases"), armor: read("reference/armor"), traits: read("reference/traits"), life: read("reference/life"),
  names: read("names"), careers, weapons: read("reference/weapons"), items: read("reference/items"), addictions: read("reference/addictions"),
  conditions: read("reference/conditions"), cards: Object.values(careers).flatMap(c => c.cards || []), talents: read("reference/talents"), stressors: read("reference/stressors"), enh: read("reference/enh")
};
const noIds = value => JSON.parse(JSON.stringify(value, (key, v) => key === "id" ? undefined : v));

/** The steps a player might take, in order. */
const PLAN = [
  ["new", null, {name: "Mara Quispe", origin: "Downweller", rerollOnes: false}],
  ["enter", null, {id: "navy", guarantee: true}],
  ["term", null, {}], ["term", null, {}],
  ["move", null, {take: "material", next: {id: "criminals", guarantee: true}}],
  ["term", null, {}],
  ["out", null, {take: "cash"}],
  ["enter", null, {id: "university", guarantee: true}],
  ["term", null, {}]
];

test("a character built step by step, one die at a time, equals the same steps rolled in one go", () => {
  for ( let n = 0; n < 5; n++ ) {
    const rand = rng(900 + n), numbers = [];
    const stream = () => { let i = 0; return sides => { while ( numbers.length <= i ) numbers.push(rand()); return Math.floor(numbers[i++] * sides) + 1; }; };
    const one = stream(), many = stream();

    // In one go: each step called with a plain die.
    let direct = null;
    for ( const [kind, , args] of PLAN ) direct = STEPS[kind](direct && JSON.parse(JSON.stringify(direct)), args, lifeContext(tables, one), tables).ch;

    // One die at a time: each step stops at the next die, which is handed over.
    let stepped = null, prompts = 0;
    for ( const [kind, , args] of PLAN ) {
      const tape = createTape();
      for ( ;; ) {
        const r = runStep(tape, kind, stepped, args, tables);
        if ( r.done ) { stepped = r.value.ch; break; }
        enter(tape, r.need, r.need.group ? r.need.group.map(item => many(item.sides)) : many(r.need.sides));
        prompts++;
      }
    }
    assert.ok(prompts > 30, `only ${prompts} prompts`);
    assert.deepEqual(noIds(stepped), noIds(direct), `character ${n}`);
  }
});

test("a step does not change the character it was given until it is done", () => {
  const rand = rng(31), roll = sides => Math.floor(rand() * sides) + 1;
  const tape = createTape();
  const first = runStep(tape, "new", null, {name: "A", origin: "Downweller", rerollOnes: false}, tables, {fill: roll, auto: roll});
  assert.ok(first.done);
  const before = JSON.stringify(first.value.ch);
  const second = runStep(createTape(), "enter", first.value.ch, {id: "navy", guarantee: true}, tables);
  assert.ok(second.need);
  assert.equal(JSON.stringify(first.value.ch), before);
});
