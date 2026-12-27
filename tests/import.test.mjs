/**
 * The importer for characters exported by the web companion app, run on the sample character (Alejandro Rojas).
 * Skips the sample tests when the file is not on this machine.
 */
import {test, describe} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {convertAppCharacter, convertItem, looksLikeAppCharacter} from "../module/import/app-character.mjs";
import {ATTRIBUTE_NAMES, CONDITIONS, LOCATIONS, QUALITIES, STORED_ATTRIBUTES} from "../module/config/rules.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const samplePath = [
  process.env.APP_CHARACTER,
  path.resolve(here, "../../../../../Alien Suns Material/Character sheet latest/Alejandro Rojas.json")
].filter(Boolean).find(p => fs.existsSync(p));
const skillList = JSON.parse(fs.readFileSync(path.resolve(here, "../data/skills.json"), "utf8"));
const sample = samplePath ? JSON.parse(fs.readFileSync(samplePath, "utf8")) : null;
const options = {skip: sample ? false : "the sample character is not on this machine"};

describe("importing the sample character", options, () => {
  const {actor, items, notes} = sample ? convertAppCharacter(sample, skillList) : {};

  test("it is recognised, and named", () => {
    assert.ok(looksLikeAppCharacter(sample));
    assert.equal(actor.name, "Alejandro Rojas");
    assert.equal(actor.type, "character");
  });

  test("attributes keep their active score, with spent points kept as spent", () => {
    for ( const key of STORED_ATTRIBUTES ) {
      const a = actor.system.attributes[key], name = ATTRIBUTE_NAMES[key];
      assert.equal(a.value - a.spent, sample.attr[name], name);
      assert.equal(a.spent, sample.spent[name]);
    }
  });

  test("stress, heat, fame, hardening and the body", () => {
    assert.equal(actor.system.stress.value, 17);
    assert.equal(actor.system.heat, 4);
    assert.equal(actor.system.fame, 8);
    assert.deepEqual(actor.system.hardened, ["Attrition: Sleep Deprivation"]);
    assert.deepEqual(Object.keys(actor.system.damage), LOCATIONS);
    assert.deepEqual(actor.system.ammo, [{type: "FMJr", rounds: 40}]);
    assert.equal(actor.system.bio.ethnicity, "Central / South American");
    assert.match(actor.system.talent.name, /Heavy Machinery, Fortify/);
  });

  test("every skill comes across, with its focus", () => {
    const skills = items.filter(i => i.type === "skill");
    assert.equal(skills.length, sample.skills.length);
    for ( const [i, s] of sample.skills.entries() ) {
      assert.equal(skills[i].name, s.n);
      assert.equal(skills[i].system.level, s.v);
      assert.equal(skills[i].system.focus, s.f ?? "");
      assert.ok(skills[i].system.attributes.includes(skills[i].system.attribute), `${s.n} attribute`);
    }
  });

  test("every item comes across with its kind, state and Uses", () => {
    const gear = items.filter(i => i.type !== "skill");
    assert.equal(gear.length, sample.items.length);
    for ( const [i, source] of sample.items.entries() ) {
      const made = gear[i];
      assert.equal(made.name, source.name);
      assert.equal(made.type, source.armor ? "armor" : "gear");
      assert.ok(QUALITIES.some(q => q.key === made.system.quality), `${source.name} quality ${made.system.quality}`);
      assert.ok(CONDITIONS.some(c => c.key === made.system.condition));
      if ( source.max ) assert.deepEqual(made.system.uses, {value: source.uses, max: source.max});
      if ( source.armor ) {
        assert.equal(made.system.worn, !!source.worn);
        assert.deepEqual(Object.values(made.system.rating), source.armor.ar);
      }
    }
    assert.equal(gear.find(i => i.name === "Repair Kit").system.quality, "reliableIndustrial");
    assert.equal(gear.find(i => i.name === "Repair Kit").system.condition, "good");
  });

  test("what was left behind is reported, and kept in the Notes", () => {
    assert.ok(notes.some(n => /ledger/i.test(n)));
    assert.match(actor.system.notes, /Noor Mansour/);
    assert.match(actor.system.notes, /Mooch/);
  });
});

describe("importing is tolerant", () => {
  test("a nearly empty character still imports", () => {
    const {actor, items} = convertAppCharacter({name: "Nobody", attr: {}, skills: []});
    assert.equal(actor.name, "Nobody");
    assert.equal(items.length, 0);
    assert.equal(actor.system.attributes.str.value, 50);
  });

  test("odd values are skipped or fixed, never thrown", () => {
    const {actor, items} = convertAppCharacter({
      name: 5, attr: {Strength: "abc"}, skills: [null, {n: "Unheard Of", v: 500, a: "Nonsense"}], items: [{name: "Thing", q: "Weird", c: "Odd", qty: -3}, {}],
      dmg: "x", ammo: {"9mm": "lots"}, conditions: [{n: "Insomnia", f: "??"}], stress: 400
    });
    assert.equal(actor.system.stress.value, 100);
    assert.equal(items.find(i => i.name === "Unheard Of").system.level, 100);
    assert.equal(items.filter(i => i.type === "gear").length, 1);
    assert.equal(actor.system.conditions[0].form, "Serious");
  });

  test("a gun comes across with its magazine, ammunition and ranges", () => {
    const made = convertItem({name: "Pistol", qty: 1, q: "Standard", c: "Used", w: {k: "gun", cl: "I", dmg: 12, mag: 15, in: 9, rng: [0, -5, -10, null], ammo: ["9mm FMJ"], load: "9mm FMJ", auto: 0}});
    assert.equal(made.type, "weapon");
    assert.deepEqual(made.system.magazine, {value: 9, max: 15});
    assert.equal(made.system.ranges.length, 10);
    assert.deepEqual(made.system.ranges.slice(0, 5), [0, -5, -10, null, null]);
  });

  test("a file from somewhere else is not taken for a character", () => {
    assert.equal(looksLikeAppCharacter({hello: 1}), false);
    assert.equal(looksLikeAppCharacter(null), false);
  });
});
