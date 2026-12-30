/**
 * Differential tests for the shop: what is for sale in each category, and what it costs, against the web companion app.
 * They skip themselves when the app is not on this machine.
 *
 * Compared with the same dice: every category's list (with and without a character who owns guns), `find`, `price` over
 * every Quality and Condition and odd quantities and rolls, and the Quality and Condition notes.
 */
import {test, describe} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {appPath, loadApp} from "./oracle/load-app.mjs";
import {pick, rng} from "./oracle/fixtures.mjs";
import {APP_CONDITIONS, APP_QUALITIES} from "../module/config/rules.mjs";
import {CATEGORIES, CONDITION_PRICE, QUALITY, TAB_NAMES, find, list, notes, price} from "../module/rules/shop.mjs";

const plain = value => JSON.parse(JSON.stringify(value));
const app = appPath ? loadApp() : null;
const options = {skip: app ? false : "the web companion app is not on this machine"};
const read = name => JSON.parse(fs.readFileSync(new URL(`../data/reference/${name}.json`, import.meta.url), "utf8"));
const tables = {weapons: read("weapons"), armor: read("armor"), items: read("items")};

/** An app item, as a purchase makes it, to give a character something to own. */
const owns = (...names) => ({items: names.map(n => app.Effects.build({t: "weapon", x: tables.weapons.find(w => w.n === n)}, {})), ammo: {}});

describe("the shop matches the app", options, () => {
  test("the tables: Quality prices, Condition prices, categories and tab names", () => {
    assert.deepEqual(plain(QUALITY), plain(app.Shop.QUALITY));
    assert.deepEqual(plain(CONDITION_PRICE), plain(app.Shop.COND));
    assert.deepEqual(CATEGORIES, plain(app.Shop.CATS));
    assert.deepEqual(plain(TAB_NAMES), plain(app.Shop.TABS));
    assert.deepEqual(Object.keys(QUALITY).every(q => APP_QUALITIES.includes(q)), true);
    assert.deepEqual(Object.keys(CONDITION_PRICE), APP_CONDITIONS);
  });

  test("every category lists the same things, for someone with no gear and for someone with guns", () => {
    const guns = tables.weapons.filter(w => w.k === "gun" && w.ammo.length).slice(0, 12).map(w => w.n);
    for ( const category of CATEGORIES ) {
      for ( const names of [[], guns.slice(0, 1), guns.slice(2, 5), guns] ) {
        const character = names.length ? owns(...names) : {items: [], ammo: {}};
        const ours = list(tables, category, character), theirs = app.Shop.list(app.reference, category, character);
        assert.deepEqual(plain(ours), plain(theirs), `${category} with ${names.length} guns`);
        assert.ok(category === "Refills" || ours.length, `${category} is empty`);
      }
    }
    // Without a character at all, as well.
    for ( const category of CATEGORIES ) assert.deepEqual(plain(list(tables, category)), plain(app.Shop.list(app.reference, category)), category);
  });

  test("find: every item for sale, and names that are not", () => {
    for ( const category of CATEGORIES ) {
      for ( const entry of list(tables, category) ) {
        assert.deepEqual(plain(find(tables, entry.x.n)), plain(app.Shop.find(app.reference, entry.x.n)), entry.x.n);
      }
    }
    for ( const name of ["", "Nothing Like This", "NOVA Rifle", "Refill: Suit Air"] ) {
      assert.deepEqual(plain(find(tables, name)), plain(app.Shop.find(app.reference, name)), name);
    }
  });

  test("price: every Quality and Condition, odd quantities and seller's rolls", () => {
    const rand = rng(8800), entries = CATEGORIES.flatMap(c => list(tables, c)), seen = {rolled: 0, missing: 0, many: 0};
    const qualities = [...Object.keys(QUALITY), "Reliable", "Hi-Tech", "", undefined], conditions = Object.keys(CONDITION_PRICE);
    const quantities = [1, 2, 3, 5, 12, 50, 0, -2, 2.7, "3", "x", undefined, 1e3], rolls = [1, 2, 4, 5, 9, 10, 11, 0, "6", "", "q", undefined];
    for ( let n = 0; n < 30000; n++ ) {
      const entry = pick(rand, entries), o = {q: pick(rand, qualities), c: pick(rand, conditions), qty: pick(rand, quantities), roll: pick(rand, rolls)};
      const expected = app.Shop.price(entry, o), got = price(entry, o);
      assert.equal(got, expected, `${entry.x.n} ${JSON.stringify(o)}`);
      if ( got === null ) seen.missing++; else if ( ["Kludged", "Ad-Hoc"].includes(o.q) ) seen.rolled++;
      if ( got > 1000 ) seen.many++;
    }
    assert.ok(seen.rolled > 100 && seen.missing > 100 && seen.many > 100, JSON.stringify(seen));
  });

  test("notes: what each Quality and Condition does to a weapon, an item and armor", () => {
    for ( const t of ["weapon", "item", "armor"] ) {
      for ( const q of Object.keys(QUALITY) ) for ( const c of APP_CONDITIONS ) assert.deepEqual(notes({t}, q, c), plain(app.Shop.notes({t}, q, c)), `${t} ${q} ${c}`);
    }
  });
});
