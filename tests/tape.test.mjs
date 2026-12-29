import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createTape, run, enter, back} from "../module/rules/tape.mjs";
import {context} from "../module/rules/chargen.mjs";
import {generateCharacter} from "../module/rules/generate.mjs";
import {livePath} from "../module/rules/lifepath.mjs";
import {rng} from "./oracle/fixtures.mjs";

const read = name => JSON.parse(fs.readFileSync(new URL(`../data/${name}.json`, import.meta.url), "utf8"));
const careers = Object.fromEntries(fs.readdirSync(new URL("../data/careers/", import.meta.url)).filter(f => f.endsWith(".json")).map(f => [f.replace(/\.json$/, ""), read(`careers/${f.replace(/\.json$/, "")}`)]));
const tables = {
  skills: read("skills"), aliases: read("skill-aliases"), armor: read("reference/armor"), traits: read("reference/traits"), life: read("reference/life"),
  names: read("names"), careers, weapons: read("reference/weapons"), items: read("reference/items"), addictions: read("reference/addictions"),
  conditions: read("reference/conditions"), cards: Object.values(careers).flatMap(c => c.cards || []), talents: read("reference/talents"), stressors: read("reference/stressors"), enh: read("reference/enh")
};

/** A whole life, from scratch, with the dice it is handed. */
const life = d => {
  const ch = generateCharacter({name: "Mara Quispe", origin: "Downweller", rerollOnes: false}, tables, d);
  livePath(ch, {...context(tables, d), careers, talents: tables.talents, stressors: tables.stressors}, {careers: [{id: "navy", terms: 2}]});
  // Item and character ids are random, so they are left out.
  return JSON.parse(JSON.stringify(ch, (key, value) => key === "id" ? undefined : value));
};

test("a run stops at the first die the tape lacks, and goes on when it is given", () => {
  const tape = createTape();
  const script = d => d(10, "first") + d(100, "second");
  let r = run(tape, script);
  assert.equal(r.need.index, 0);
  assert.equal(r.need.label, "first");
  enter(tape, r.need, 4);
  r = run(tape, script);
  assert.equal(r.need.index, 1);
  assert.equal(r.need.sides, 100);
  enter(tape, r.need, 50);
  r = run(tape, script);
  assert.deepEqual([r.done, r.value], [true, 54]);
});

test("back takes away the player's last roll and what the program rolled after it", () => {
  const tape = createTape();
  tape.rolls.push({sides: 10, value: 3, auto: false}, {sides: 10, value: 4, auto: true}, {sides: 10, value: 5, auto: true});
  back(tape);
  assert.equal(tape.rolls.length, 0);
});

test("a life run one die at a time from a tape equals the same life rolled in one go", () => {
  for ( let n = 0; n < 6; n++ ) {
    const rand = rng(777 + n), numbers = [];
    const stream = () => { let i = 0; return sides => { while ( numbers.length <= i ) numbers.push(rand()); return Math.floor(numbers[i++] * sides) + 1; }; };
    const direct = life(stream());
    const pull = stream(), tape = createTape();
    let result, asked = 0;
    for ( ;; ) {
      result = run(tape, life);
      if ( result.done ) break;
      // A group is entered all at once, in order.
      enter(tape, result.need, result.need.group ? result.need.group.map(item => pull(item.sides)) : pull(result.need.sides));
      asked++;
    }
    assert.ok(asked > 20, `only ${asked} prompts`);
    assert.deepEqual(result.value, direct, `life ${n}`);
  }
});

test("dice that belong together are asked for as a group, and entered all at once", async () => {
  const {rollTogether} = await import("../module/rules/tape.mjs");
  const tape = createTape();
  const script = d => rollTogether(d, [{sides: 10, label: "a"}, {sides: 10, label: "b"}, {sides: 100, label: "c"}]).join(",");
  let r = run(tape, script);
  assert.equal(r.need.group.length, 3);
  assert.equal(r.need.index, 0);
  enter(tape, r.need, [1, 2, 99]);
  r = run(tape, script);
  assert.equal(r.value, "1,2,99");
  // Without a tape, the same call just rolls one die after another.
  let n = 0;
  assert.deepEqual(rollTogether(() => ++n, [{sides: 10}, {sides: 10}]), [1, 2]);
});

test("every die a life asks the player for says what it is for", () => {
  const rand = rng(4242);
  const roll = sides => Math.floor(rand() * sides) + 1;
  const plan = [{id: "marines", terms: 2}, {id: "criminals", terms: 1}];
  const script = d => {
    const ch = generateCharacter({name: "", origin: ""}, tables, d);
    livePath(ch, {...context(tables, d), careers, talents: tables.talents, stressors: tables.stressors}, {careers: plan, university: true});
    return ch;
  };
  const tape = createTape();
  let prompts = 0;
  for ( ;; ) {
    const result = run(tape, script, {auto: roll});
    if ( result.done ) break;
    prompts++;
    const items = result.need.group ?? [result.need];
    for ( const item of items ) assert.ok(item.label || item.info?.options, `a die with no label (d${item.sides})`);
    enter(tape, result.need, result.need.group ? result.need.group.map(item => roll(item.sides)) : roll(result.need.sides));
  }
  assert.ok(prompts > 50, `only ${prompts} prompts`);
});
