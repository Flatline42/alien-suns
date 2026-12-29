/**
 * Differential tests for Enhancements: the Attribute bonuses, the Hit Points of replaced limbs and the Empathy a part
 * costs, against the web companion app. Fitting one during Character Generation is checked with the life stories in
 * tests/lifepath.oracle.test.mjs and tests/term.oracle.test.mjs.
 */
import {test, describe} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {appPath, loadApp} from "./oracle/load-app.mjs";
import {appCharacter, between, pick, rng} from "./oracle/fixtures.mjs";
import {empathyLoss, enhancementBonus, limbHitPoints, whatIsNeeded} from "../module/rules/enh.mjs";

const plain = value => JSON.parse(JSON.stringify(value));
const app = appPath ? loadApp() : null;
const options = {skip: app ? false : "the web companion app is not on this machine"};
const list = JSON.parse(fs.readFileSync(new URL("../data/reference/enh.json", import.meta.url), "utf8"));
const QUALITIES = ["Kludged", "Ad-Hoc", "Inferior", "Knock-off", "Cheap", "Standard", "Reliable (Expeditionary)", "Reliable (Military)", "High-End", "Elite", "Hi-Tech", "Experimental"];
const CONDITIONS = ["Mint", "Pristine", "New", "Good", "Used", "Worn", "Shabby", "Malfunctioning", "Damaged", "Broken", "Ruined"];

describe("Enhancements match the app", options, () => {
  test("Attribute bonuses and limb Hit Points", () => {
    const rand = rng(515);
    let withBonus = 0, withLimbs = 0;
    for ( let n = 0; n < 1500; n++ ) {
      const ch = appCharacter({attr: {str: between(rand, 20, 110), dex: between(rand, 20, 110), agil: between(rand, 20, 110), sta: between(rand, 20, 110)}});
      for ( const name of ["Intellect", "Recall", "Empathy", "Conviction", "Intuition", "Composure", "Risk Profile", "Physical Looks", "Optical", "Auditory", "Tactile", "Smell/Taste"] ) ch.attr[name] = between(rand, 10, 120);
      ch.mods = [];
      for ( let i = between(rand, 1, 6); i > 0; i-- ) {
        const entry = pick(rand, list);
        ch.mods.push(app.Enh.fix({
          e: entry.n, q: pick(rand, QUALITIES), c: pick(rand, CONDITIONS), k: between(rand, -17, 10),
          o: rand() < 0.7 ? undefined : "Left", rb: rand() < 0.15 ? 1 : 0, on: rand() < 0.25 ? 0 : 1
        }));
      }
      const expected = app.Enh.bonus(ch), expectedLimbs = app.Enh.limbs(ch);
      assert.deepEqual(plain(enhancementBonus(ch, list)), plain(expected), `bonus, case ${n}`);
      assert.deepEqual(plain(limbHitPoints(ch, list)), plain(expectedLimbs), `limbs, case ${n}`);
      if ( Object.keys(expected).length ) withBonus++;
      if ( Object.keys(expectedLimbs).length ) withLimbs++;
    }
    assert.ok(withBonus > 800 && withLimbs > 150, `the test must reach bonuses (${withBonus}) and limbs (${withLimbs})`);
  });

  test("what an Enhancement needs first, and what it costs in Empathy", () => {
    const rand = rng(77);
    for ( let n = 0; n < 600; n++ ) {
      const ch = appCharacter();
      ch.mods = [];
      for ( let i = between(rand, 0, 4); i > 0; i-- ) ch.mods.push(app.Enh.fix({e: pick(rand, list).n}));
      const entry = pick(rand, list);
      assert.equal(whatIsNeeded(ch, entry, list), app.Enh.need(ch, app.Enh.get(entry.n)), `needs, ${entry.n}`);
      assert.deepEqual(plain(empathyLoss(entry)), plain(app.Enh.lossOf(entry)), `Empathy, ${entry.n}`);
    }
  });
});
