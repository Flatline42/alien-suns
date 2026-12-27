import {test, describe} from "node:test";
import assert from "node:assert/strict";
import {parseUses} from "../module/rules/gear.mjs";
import {CONDITIONS, CRITICAL_FAILURE, CRITICAL_SUCCESS, FIRE_MODES, QUALITIES, RANGE_BANDS, RESULT_TIERS, STARTER_CLOTHES} from "../module/config/rules.mjs";
import fs from "node:fs";
import {CATEGORIES, categoryOf} from "../module/rules/catalogue.mjs";

const read = name => JSON.parse(fs.readFileSync(new URL(`../data/reference/${name}.json`, import.meta.url), "utf8"));

describe("Uses from the item lists", () => {
  test("every kind of text the lists use", () => {
    assert.deepEqual(parseUses("6"), {fixed: 6});
    assert.deepEqual(parseUses("6x10"), {fixed: 60});
    assert.deepEqual(parseUses("1D6+2"), {dice: "1D6+2"});
    assert.deepEqual(parseUses("2d10"), {dice: "2D10"});
    assert.deepEqual(parseUses("As Handheld"), {fixed: 6});
    for ( const none of ["Permanent", "Permanent until flagged", "N/A", "", undefined, "0"] ) assert.equal(parseUses(none), null, String(none));
  });

  test("every Uses text in the item list is understood or deliberately ignored", () => {
    const ignored = new Set(["N/A", "Permanent", "Permanent until flagged", ""]);
    for ( const item of read("items") ) {
      const text = item.uses ?? "";
      assert.ok(parseUses(text) || ignored.has(text), `${item.n}: "${text}"`);
    }
  });
});

describe("gear data", () => {
  test("Condition and Quality keys are unique and have words in the language file", () => {
    const lang = JSON.parse(fs.readFileSync(new URL("../lang/en.json", import.meta.url), "utf8")).ALIENSUN;
    for ( const c of CONDITIONS ) assert.ok(lang.Condition[c.key], c.key);
    for ( const q of QUALITIES ) assert.ok(lang.Quality[q.key], q.key);
    assert.equal(new Set(CONDITIONS.map(c => c.key)).size, CONDITIONS.length);
    assert.equal(new Set(QUALITIES.map(q => q.key)).size, QUALITIES.length);
  });

  test("the starting clothes are in the armor list", () => {
    const names = read("armor").map(a => a.n);
    for ( const clothes of STARTER_CLOTHES ) assert.ok(names.includes(clothes), clothes);
  });

  test("every armor and gun entry has what the item needs", () => {
    for ( const a of read("armor") ) assert.equal(a.ar.length, 7, a.n);
    for ( const w of read("weapons").filter(x => x.k === "gun") ) {
      assert.equal(w.rng.length, 10, w.n);
      assert.ok(w.ammo.length && w.mag >= 0, w.n);
    }
  });
});

describe("attack words", () => {
  const lang = JSON.parse(fs.readFileSync(new URL("../lang/en.json", import.meta.url), "utf8")).ALIENSUN;

  test("every attack outcome, fire mode, range and error has words", () => {
    for ( const tier of [...RESULT_TIERS, CRITICAL_SUCCESS, CRITICAL_FAILURE] ) assert.ok(lang.Attack.Outcome[tier.attack.key], tier.attack.key);
    for ( const mode of Object.keys(FIRE_MODES) ) assert.ok(lang.Attack[`Mode_${mode}`] && lang.Attack.Part[mode], mode);
    for ( const band of RANGE_BANDS ) assert.ok(lang.Range[band], band);
    for ( const key of ["range", "boatTail", "thrown", "closeQuarters", "weaponCondition"] ) assert.ok(lang.Attack.Part[key], key);
    for ( const key of ["tooFarToReach", "outOfRange", "cannotThrow", "tooFarToThrow", "empty", "burstShort"] ) assert.ok(lang.Attack.Error[key], key);
    for ( const key of ["drop", "toss", "fling"] ) assert.ok(lang.Attack[`Event_${key}`], key);
  });
});

describe("catalogue categories", () => {
  const lang = JSON.parse(fs.readFileSync(new URL("../lang/en.json", import.meta.url), "utf8")).ALIENSUN.Gear.Category;

  test("every entry lands in a known category, and every category has words and entries", () => {
    for ( const [file, type] of [["weapons", "weapon"], ["armor", "armor"], ["items", "gear"]] ) {
      const used = new Set();
      for ( const entry of read(file) ) {
        const category = categoryOf(type, entry);
        assert.ok(CATEGORIES[type].includes(category), `${entry.n}: ${category}`);
        used.add(category);
      }
      for ( const category of CATEGORIES[type] ) {
        assert.ok(lang[category], category);
        assert.ok(used.has(category) || category === "otherGear", `${type}: nothing is ${category}`);
      }
    }
  });
});
