/**
 * Differential tests for gear: our condition, quality, ammunition and armor-layer rules against the web companion app.
 * They skip themselves when the app is not on this machine.
 */
import {test, describe} from "node:test";
import assert from "node:assert/strict";
import {appPath, loadApp} from "./oracle/load-app.mjs";
import {appCharacter, between, pick, rng} from "./oracle/fixtures.mjs";
import {AMMO_DAMAGE, ARMOR_CLASS, CONDITIONS, LOCATIONS, QUALITIES} from "../module/config/rules.mjs";
import {
  ammoDamage, ammoKey, armorClassLevel, armorState, carriedMass, isCarried, itemLabel, itemModifier, spreadLayerDamage,
  wearCondition
} from "../module/rules/gear.mjs";
import {derivedStats} from "../module/rules/body.mjs";

const plain = value => JSON.parse(JSON.stringify(value));
const app = appPath ? loadApp() : null;
const options = {skip: app ? false : "the web companion app is not on this machine"};

/** The app's items in our shape and back. The app keeps Condition and Quality as words; we keep keys, in the same order. */
const conditionName = key => app.Engine.CONDS[CONDITIONS.findIndex(c => c.key === key)];
const qualityName = key => app.Engine.QUALS[QUALITIES.findIndex(q => q.key === key)];

describe("gear tables match the app", options, () => {
  test("Condition levels: to-hit and damage modifiers, in the same order", () => {
    assert.equal(CONDITIONS.length, app.Engine.CONDS.length);
    assert.deepEqual(CONDITIONS.map(c => c.toHit), plain(app.Engine.CTH));
    assert.deepEqual(CONDITIONS.map(c => c.dm), plain(app.Engine.CDM));
  });

  test("Quality levels: damage and modifiers, in the same order", () => {
    assert.equal(QUALITIES.length, app.Engine.QUALS.length);
    assert.deepEqual(QUALITIES.map(q => q.damage), plain(app.Engine.QDMG));
    assert.deepEqual(QUALITIES.map(q => q.dm), plain(app.Engine.QDM));
  });

  test("ammunition damage, including names the app does not know", () => {
    assert.deepEqual(AMMO_DAMAGE, plain(app.Engine.AMMO));
    for ( const name of ["5.56mm FMJ", "9mm JHP", "9mm Pr", "12ga Flechette", "7.62mm APFSDS", "Gauss slug", "", "Mystery", "9mm LRNr"] ) {
      assert.equal(ammoKey(name), app.Engine.ammoKey(name), name);
      assert.equal(ammoDamage(name), app.Engine.ammoDm(name), name);
    }
  });

  test("Armor Class numerals", () => {
    for ( const numeral of ["0", 0, "I", "II", "III", "IV", "V", "VI", "VII", "", undefined] ) {
      assert.equal(armorClassLevel(numeral), app.Engine.cl(numeral), String(numeral));
    }
    assert.deepEqual(ARMOR_CLASS, {0: 0, I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7});
  });

  test("the modifier an item gives to a roll", () => {
    for ( const q of QUALITIES ) for ( const c of CONDITIONS ) {
      const m = itemModifier(q.key, c.key);
      assert.equal(m.quality, app.Engine.QDM[app.Engine.QUALS.indexOf(qualityName(q.key))]);
      assert.equal(m.condition, app.Engine.CDM[app.Engine.CONDS.indexOf(conditionName(c.key))]);
    }
  });

  test("wearing an item down by levels", () => {
    for ( const c of CONDITIONS ) for ( let levels = 0; levels <= 5; levels++ ) {
      const item = {name: "Thing", c: conditionName(c.key)};
      app.Play.wear(item, levels);
      assert.equal(conditionName(wearCondition(c.key, levels)), item.c, `${c.key} - ${levels}`);
    }
  });
});

/** A random armor piece in both shapes. */
function randomPiece(rand, id) {
  const ar = LOCATIONS.map(() => rand() < 0.3 ? 0 : between(rand, 1, 9));
  const damage = ar.map(a => a ? between(rand, 0, a + 1) : between(rand, 0, 1));
  const klass = pick(rand, ["I", "II", "III", "IV", "V", "VI", "VII", "0"]);
  const th = between(rand, 0, 6), co = between(rand, 0, 6), ra = between(rand, 0, 6);
  const bulk = between(rand, 0, 5);
  const reduced = {ra: between(rand, 0, 3), th: between(rand, 0, 3), co: between(rand, 0, 3)};
  const mass = between(rand, 0, 100) / 10;
  const appItem = {id, name: id, qty: between(rand, 1, 3), mass, worn: 1, stored: 0, armor: {cl: klass, ar: [...ar], dmg: [...damage], th, co, ra, bulk, rd: {...reduced}}};
  const ours = {id, class: klass, ar, damage, th, co, ra, bulk, reduced, mass, quantity: appItem.qty, armor: true, worn: true};
  return {appItem, ours};
}

describe("armor layers match the app", options, () => {
  test("worn armor adds up by location, including class, wear and the resistances", () => {
    const rand = rng(77);
    for ( let n = 0; n < 500; n++ ) {
      const pieces = Array.from({length: between(rand, 0, 5)}, (_, i) => randomPiece(rand, `p${i}`));
      const ch = appCharacter();
      ch.items = pieces.map(p => p.appItem);
      const D = app.Engine.derive(ch);
      const ours = armorState(pieces.map(p => p.ours));
      assert.deepEqual(ours.ar, plain(D.ar), `AR ${n}`);
      assert.deepEqual(ours.damaged, plain(D.arDmg), `damage ${n}`);
      assert.deepEqual(ours.class, plain(D.arCl), `class ${n}`);
      assert.equal(ours.ra, D.ra); assert.equal(ours.th, D.th); assert.equal(ours.co, D.co);
      assert.equal(ours.bulk, D.bulk);
    }
  });

  test("only worn armor counts, and only carried gear weighs anything", () => {
    const rand = rng(5);
    for ( let n = 0; n < 200; n++ ) {
      const pieces = Array.from({length: between(rand, 1, 6)}, (_, i) => randomPiece(rand, `p${i}`));
      for ( const p of pieces ) { // take some off, and add loose gear
        const off = rand() < 0.4, stowed = rand() < 0.4;
        p.appItem.worn = off ? 0 : 1; p.appItem.stored = off ? 1 : 0; p.ours.worn = !off;
        if ( rand() < 0.5 ) { delete p.appItem.armor; p.appItem.stored = stowed ? 1 : 0; p.ours = {...p.ours, armor: false, stored: stowed}; }
      }
      const ch = appCharacter();
      ch.items = pieces.map(p => p.appItem);
      const D = app.Engine.derive(ch);
      assert.ok(Math.abs(carriedMass(pieces.map(p => p.ours)) - D.load) < 1e-9, `load ${n}`);
      assert.deepEqual(pieces.map(p => isCarried(p.ours)), pieces.map(p => !!app.Engine.on(p.appItem)));
      const worn = pieces.filter(p => p.ours.armor && p.ours.worn).map(p => p.ours);
      assert.equal(armorState(worn).bulk, D.bulk);
    }
  });

  test("Action Points with the Bulk and load of real gear", () => {
    const rand = rng(11);
    for ( let n = 0; n < 200; n++ ) {
      const pieces = Array.from({length: between(rand, 0, 5)}, (_, i) => randomPiece(rand, `p${i}`));
      const ch = appCharacter({attr: {str: between(rand, 10, 90), sta: 50, agil: 50, conv: 50, emp: 50}});
      ch.items = pieces.map(p => p.appItem);
      const D = app.Engine.derive(ch);
      const load = carriedMass(pieces.map(p => p.ours));
      const stats = derivedStats({
        str: ch.attr.Strength, sta: 50, agil: 50, conv: 50, emp: 50, bulk: armorState(pieces.map(p => p.ours)).bulk, load
      });
      assert.equal(stats.actionPoints, D.ap, `AP ${n}`);
    }
  });

  test("damage spread over the layers at a location, and mended again", () => {
    const rand = rng(31);
    for ( let n = 0; n < 500; n++ ) {
      const pieces = Array.from({length: between(rand, 1, 4)}, (_, i) => randomPiece(rand, `p${i}`));
      const ch = appCharacter();
      ch.items = pieces.map(p => p.appItem);
      const loc = between(rand, 0, 6), total = between(rand, 0, 25);
      const result = spreadLayerDamage(pieces.map(p => ({id: p.ours.id, class: p.ours.class, ar: p.ours.ar[loc], damage: p.ours.damage[loc]})), total);
      app.Play.layer(ch, loc, total);
      for ( const p of pieces ) assert.equal(result[p.ours.id], p.appItem.armor.dmg[loc], `piece ${p.ours.id}, case ${n}`);
    }
  });

  test("an item's name with its colour in front", () => {
    const colours = ["", "Blue", "Blue, with stripes", "Dark green, faded, patched"];
    for ( const col of colours ) {
      for ( const name of ["T-Shirt / Blouse", "Jeans", ""] ) assert.equal(itemLabel(name, col), app.Engine.iname({name, col}), `${name} / ${col}`);
    }
  });
});
