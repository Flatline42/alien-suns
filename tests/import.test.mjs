/**
 * The importer for characters exported by the web companion app, run on the sample character (Alejandro Rojas).
 * Skips the sample tests when the file is not on this machine.
 */
import {test, describe} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {convertAppCharacter, convertEnhancement, convertItem, genderText, looksLikeAppCharacter} from "../module/import/app-character.mjs";
import {ATTRIBUTE_NAMES, CONDITIONS, LOCATIONS, QUALITIES, STORED_ATTRIBUTES} from "../module/config/rules.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const samplePath = [
  process.env.APP_CHARACTER,
  path.resolve(here, "../../../../../Alien Suns Material/Character sheet latest/Alejandro Rojas.json")
].filter(Boolean).find(p => fs.existsSync(p));
const skillList = JSON.parse(fs.readFileSync(path.resolve(here, "../data/skills.json"), "utf8"));
const talentTable = JSON.parse(fs.readFileSync(path.resolve(here, "../data/reference/talents.json"), "utf8"));
const sample = samplePath ? JSON.parse(fs.readFileSync(samplePath, "utf8")) : null;
const options = {skip: sample ? false : "the sample character is not on this machine"};

describe("importing the sample character", options, () => {
  const {actor, items, notes} = sample ? convertAppCharacter(sample, skillList, talentTable) : {};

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
    assert.equal(actor.system.bio.age, 36);
    assert.equal(actor.system.bio.origin, "Downweller");
  });

  test("talents become items with their level, perk and the text from the talent list", () => {
    const talents = items.filter(i => i.type === "talent");
    assert.deepEqual(talents.map(t => t.name), ["Heavy Machinery", "Fortify"]);
    const [machinery, fortify] = talents.map(t => t.system);
    assert.equal(machinery.level, 45);
    assert.equal(machinery.attribute, "dex");
    assert.equal(machinery.perk, false, "the app's perk flag is kept");
    assert.equal(fortify.perk, true);
    assert.equal(fortify.perkName, "Alert List");
    assert.match(fortify.description, /<p>/);
    assert.ok(fortify.milestones.length > 0 && fortify.milestones[0].at > 0);
    assert.match(fortify.perkText, /<p>/);
  });

  test("the Personality Traits are fields of their own, not in the Notes", () => {
    assert.equal(actor.system.traits.length, sample.traits.length);
    assert.deepEqual(actor.system.traits[0], {n: sample.traits[0].n, t: sample.traits[0].t});
    assert.doesNotMatch(actor.system.notes, /Personality Traits/);
  });

  test("the Service Record names the Origin and each career", () => {
    assert.match(actor.system.bio.serviceRecord, /^Downweller\./);
    for ( const career of sample.careers ) assert.ok(actor.system.bio.serviceRecord.includes(career.name), career.name);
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
    const gear = items.filter(i => !["skill", "talent", "contact"].includes(i.type));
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

  test("cash, debt and the ledger become the character's money", () => {
    assert.equal(actor.system.money.balances.cr, sample.cash);
    assert.equal(actor.system.money.debt, sample.debt);
    assert.equal(actor.system.money.entries.length, sample.ledger.length);
    assert.ok(!notes.some(n => /ledger|money/i.test(n)));
  });

  test("Bonds, Contacts, Allies and Enemies become person items", () => {
    const people = items.filter(i => i.type === "contact");
    assert.equal(people.length, sample.bonds.length + sample.people.length);
    const bond = people.find(p => p.name === "Noor Mansour");
    assert.equal(bond.system.kind, "Bond");
    assert.equal(bond.system.relationship, "A friend met through a common interest");
    assert.equal(bond.system.standing, "Close");
    assert.equal(bond.system.score, 17);
    assert.equal(bond.system.status, "Living");
    assert.equal(bond.system.npc.attributes.PHYS, 63);
    assert.equal(bond.system.npc.ethnicity, "Northern African");
    const enemy = people.find(p => p.name === "Riley Whitaker");
    assert.equal(enemy.system.kind, "Enemy");
    assert.equal(enemy.system.affiliation, "Corporate");
    assert.equal(enemy.system.npc.job, "Small Mega-Corp");
    assert.deepEqual(people.map(p => p.system.kind).sort(), [...sample.bonds.map(() => "Bond"), ...sample.people.map(p => p.kind)].sort());
  });

  test("what is left behind is reported, and the rest is kept in the Notes", () => {
    assert.match(actor.system.notes, /Family\n- Siblings/);
    assert.doesNotMatch(actor.system.notes, /Bonds|Contacts|<h3>/);
  });
});

describe("importing is tolerant", () => {
  test("money and people in odd shapes", () => {
    const {actor, items} = convertAppCharacter({
      name: "X", attr: {}, skills: [], cash: "12.5", debt: -3, funds: {sol: 4, bad: "x"},
      ledger: [{id: "a", what: "Pay", dir: "in", amt: -5, cur: "cr"}, {what: "no currency"}, null],
      bonds: [{name: "Dead Mum", who: "Mother", gone: {state: "Deceased", term: "Childhood", age: 7, how: "Illness"}}, null],
      people: [{kind: "Nonsense", type: "Spacer"}, {kind: "Ally", npc: {name: "Zed"}}]
    });
    assert.deepEqual(actor.system.money.balances, {sol: 4, cr: 12.5});
    assert.equal(actor.system.money.debt, 0);
    assert.deepEqual(actor.system.money.entries.map(e => [e.dir, e.amount]), [["in", 5]]);
    const mum = items.find(i => i.name === "Dead Mum");
    assert.equal(mum.system.status, "Deceased");
    assert.equal(mum.system.gone.age, 7);
    assert.equal(items.find(i => i.name === "Contact: Spacer").system.kind, "Contact");
    assert.equal(items.find(i => i.name === "Zed").system.npc.rolled, true);
    assert.equal(items.find(i => i.name === "Contact: Spacer").system.npc.rolled, false);
  });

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

  test("an Enhancement comes across with its Quality, side and what it cost", () => {
    const table = [{n: "Cybernetic Hand", t: "HW", g: "Physical", d: "A hand and wrist.", m: "HP 5. +5 Dexterity."}];
    const made = convertEnhancement({e: "Cybernetic Hand", n: "Cybernetic Hand", g: "Physical", q: "Knock-off", c: "Used", on: 1, o: "Right", rb: 1, emp: 3}, table);
    assert.equal(made.type, "enhancement");
    assert.deepEqual([made.system.enhancement, made.system.kind, made.system.quality, made.system.condition, made.system.choice, made.system.empathy, made.system.rebuilt, made.system.active],
      ["Cybernetic Hand", "HW", "knockOff", "used", "Right", 3, true, true]);
    assert.match(made.system.rules, /\+5 Dexterity/);
    const own = convertEnhancement({n: "Home-made Eye", g: "Sensory", type: "Cybernetics", d: "Handy.", on: 0}, table);
    assert.deepEqual([own.system.enhancement, own.system.kind, own.system.active, own.system.typeLabel], ["", "", false, "Cybernetics"]);
    const done = convertAppCharacter({name: "A", attr: {}, skills: [], mods: [{e: "Cybernetic Hand", n: "Cybernetic Hand", q: "Standard", c: "New"}]}, [], {}, table);
    assert.equal(done.items.filter(i => i.type === "enhancement").length, 1);
  });

  test("an item keeps its colour, category and list price", () => {
    const made = convertItem({name: "T-Shirt / Blouse", qty: 1, q: "Standard", c: "Used", col: "Blue, with stripes", cat: "Clothing & Accessories", list: 40, price: 50});
    assert.equal(made.system.colour, "Blue, with stripes");
    assert.equal(made.system.category, "Clothing & Accessories");
    assert.equal(made.system.list, 40);
    assert.equal(made.system.price, 50);
    const plain = convertItem({name: "Rope", qty: 1, q: "Standard", c: "New"});
    assert.deepEqual([plain.system.colour, plain.system.category, plain.system.list], ["", "", 0]);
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

test("gender: the usual spellings and the slip \"Mail\" become Male or Female, anything else is kept", () => {
  assert.equal(genderText("Mail"), "Male");
  assert.equal(genderText(" male "), "Male");
  assert.equal(genderText("M"), "Male");
  assert.equal(genderText("female"), "Female");
  assert.equal(genderText("Androgynous"), "Androgynous");
  assert.equal(genderText(undefined), "");
});
