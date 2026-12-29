/**
 * Differential test for a whole life story (University, then careers, term by term, mustering out) against the web
 * companion app's `Gen.all` with the same dice. The whole character is compared at the end.
 */
import {test, describe} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {appPath, loadApp} from "./oracle/load-app.mjs";
import {pick, rng} from "./oracle/fixtures.mjs";
import {ORIGINS, context} from "../module/rules/chargen.mjs";
import {generateCharacter} from "../module/rules/generate.mjs";
import {livePath, CAREER_POOL} from "../module/rules/lifepath.mjs";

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

describe("a whole life story matches the app", options, () => {
  test("University, careers, terms and Mustering Out, with the same dice", () => {
    const seen = {made: 0, plans: 0, university: 0, careers: new Set(), terms: 0, streets: 0, prison: 0, fired: 0, left: 0, enhanced: 0, rebuilt: 0};
    const strip = items => plain(items).map(({id, d, issued, ...rest}) => rest);
    for ( let n = 0; n < 600; n++ ) {
      const rand = rng(390000 + n);
      const {ours, theirs} = dice(350000 + n);
      feedApp(theirs);
      try {
        const origin = pick(rand, Object.keys(ORIGINS));
        // A third of the cases choose their careers and how long to serve; the rest leave it to the dice.
        const plan = n % 3 === 0 ? Array.from({length: 1 + (n % 3)}, (_, i) => ({id: pick(rand, CAREER_POOL), terms: 1 + ((n + i) % 4)})) : null;
        const o = {name: "Mara Quispe", origin, take: [undefined, "cash", "material"][n % 3],
          ...(plan ? {careers: plan} : {}), ...(n % 4 === 1 ? {university: true} : n % 4 === 2 ? {university: false} : {})};
        const expected = app.Gen.all(JSON.parse(JSON.stringify(o)));
        const made = generateCharacter({name: o.name, origin}, tables, ours);
        const ctx = {...context(tables, ours), careers, talents: tables.talents, stressors: tables.stressors};
        livePath(made, ctx, o);

        const where = `case ${n} (${origin}${plan ? `, ${plan.map(p => p.id).join("+")}` : ""})`;
        const keys = ["t", "age", "lines", "story", "life", "rank", "left", "dep", "result"];
        const pickKeys = h => Object.fromEntries(keys.filter(k => h[k] !== undefined).map(k => [k, h[k]]));
        assert.deepEqual(made.history.map(pickKeys), plain(expected.history).map(pickKeys), `history, ${where}`);
        assert.deepEqual(plain(made.careers), plain(expected.careers), `careers, ${where}`);
        assert.deepEqual(plain(made.career ?? null), plain(expected.career ?? null), `career, ${where}`);
        for ( const key of ["skills", "talents", "attr", "bonds", "people", "injuries", "conditions", "addictions", "perks", "assets", "awards", "hardened", "todo", "ammo"] ) {
          assert.deepEqual(plain(made[key] ?? (key === "ammo" ? {} : [])), plain(expected[key] ?? (key === "ammo" ? {} : [])), `${key}, ${where}`);
        }
        assert.deepEqual(strip(made.items), strip(expected.items), `items, ${where}`);
        const noIds = mods => plain(mods ?? []).map(({id, ...rest}) => rest);
        assert.deepEqual(noIds(made.mods), noIds(expected.mods), `Enhancements, ${where}`);
        if ( made.mods?.length ) seen.enhanced++;
        if ( made.mods?.some(m => m.rb) ) seen.rebuilt++;
        for ( const key of ["age", "asleep", "stress", "fame", "heat", "cash", "debt", "healthLoss", "record", "degree", "degrees", "adult", "sponsor"] ) {
          assert.equal(made[key] || 0, expected[key] || 0, `${key}, ${where}`);
        }

        seen.made++;
        if ( plan ) seen.plans++;
        for ( const c of made.careers ) {
          seen.careers.add(c.id);
          seen.terms += c.terms;
          if ( c.id === "university" ) seen.university++;
          if ( c.id === "streets" ) seen.streets++;
          if ( c.id === "incarceration" ) seen.prison++;
          if ( c.fired ) seen.fired++;
        }
        if ( made.todo.length ) seen.left++;
      } finally { app.Engine.seed(); }
    }
    if ( process.env.SHOW_COVERAGE ) console.log({...seen, careers: [...seen.careers].sort().join()});
    assert.ok(seen.careers.size >= 20 && seen.university > 50 && seen.prison > 10 && seen.streets > 5 && seen.enhanced > 20 && seen.rebuilt > 3, JSON.stringify({...seen, careers: seen.careers.size}));
  });
});
