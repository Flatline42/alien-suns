import {test} from "node:test";
import assert from "node:assert/strict";
import {
  attributeDM, difficultyMod, parseModifiers, resolveRecovery, resolveRoll, skillImprovement, skillRating,
  stressTier, targetNumber
} from "../module/rolls/engine.mjs";
import {STRESS_TIERS} from "../module/config/rules.mjs";

const tier = key => STRESS_TIERS.find(t => t.key === key);

/* ---------- Attribute DMs ---------- */

test("attribute DM follows the Actions.pdf table", () => {
  const table = {
    0: -10, 1: -9, 5: -9, 6: -8, 10: -8, 11: -7, 15: -7, 20: -6, 25: -5, 30: -4, 35: -3, 36: -2, 40: -2, 41: -1,
    45: -1, 46: 0, 50: 0, 51: 1, 55: 1, 56: 2, 60: 2, 61: 3, 65: 3, 66: 4, 70: 4, 71: 5, 75: 5, 76: 6, 80: 6, 81: 7,
    85: 7, 86: 8, 90: 8, 91: 9, 95: 9, 96: 10, 99: 10, 100: 11, 101: 12, 105: 12, 106: 13, 110: 13, 111: 14, 115: 14,
    116: 15, 120: 15, 121: 20, 300: 20
  };
  for ( const [value, dm] of Object.entries(table) ) assert.equal(attributeDM(Number(value)), dm, `value ${value}`);
  assert.equal(attributeDM(-5), -10);
});

/* ---------- Difficulty and target number ---------- */

test("difficulty table", () => {
  assert.equal(difficultyMod("obvious"), 30);
  assert.equal(difficultyMod("routine"), 0);
  assert.equal(difficultyMod("challenging"), -20);
  assert.equal(difficultyMod("hailMary"), -80);
});

test("Actions.pdf worked example: Mechanical 54, GED 63 (+3), Difficult (-10) gives 47", () => {
  const t = targetNumber({base: 54, dm: attributeDM(63), difficulty: difficultyMod("difficult")});
  assert.equal(t.total, 47);
  const r = resolveRoll(t.total, 61);
  assert.equal(r.margin, -14);
  assert.equal(r.key, "failure");
});

test("target number includes modifiers, spend and pain", () => {
  const t = targetNumber({base: 40, dm: 2, difficulty: -10, modifiers: 3, spend: 5, pain: 4});
  assert.equal(t.total, 36);
});

test("opposed roll: 50 + (your skill - their skill), no DM and no difficulty", () => {
  const t = targetNumber({mode: "opposed", base: 60, opposing: 45, dm: 5, difficulty: -20});
  assert.equal(t.total, 65);
  assert.equal(t.dm, 0);
  assert.equal(t.difficulty, 0);
});

test("opposed roll still takes modifiers, spend and pain", () => {
  const t = targetNumber({mode: "opposed", base: 40, opposing: 60, modifiers: 2, spend: 6, pain: 3});
  assert.equal(t.total, 50 + 40 - 60 + 2 + 6 - 3);
});

test("parseModifiers", () => {
  assert.equal(parseModifiers("1, -2"), -1);
  assert.equal(parseModifiers("+5 -3"), 2);
  assert.equal(parseModifiers(""), 0);
  assert.equal(parseModifiers("abc"), 0);
  assert.equal(parseModifiers(4), 4);
});

/* ---------- Result tiers ---------- */

test("success tiers by margin", () => {
  const key = (target, roll) => resolveRoll(target, roll).key;
  assert.equal(key(60, 60), "pyrrhicVictory");
  assert.equal(key(60, 55), "pyrrhicVictory");
  assert.equal(key(60, 54), "marginal");
  assert.equal(key(60, 50), "marginal");
  assert.equal(key(60, 49), "acceptable");
  assert.equal(key(60, 40), "acceptable");
  assert.equal(key(60, 39), "success");
  assert.equal(key(60, 30), "success");
  assert.equal(key(60, 29), "goodSuccess");
  assert.equal(key(60, 20), "goodSuccess");
  assert.equal(key(60, 19), "greatSuccess");
  assert.equal(key(60, 2), "greatSuccess");
  assert.equal(key(100, 39), "legendarySuccess");
});

test("success tiers reduce stress", () => {
  const stress = (target, roll) => resolveRoll(target, roll).stress;
  assert.equal(stress(60, 55), 0);
  assert.equal(stress(60, 39), -1);
  assert.equal(stress(60, 29), -2);
  assert.equal(stress(60, 19), -3);
  assert.equal(stress(100, 39), -4);
});

test("failure tiers and stress", () => {
  const r = (target, roll) => resolveRoll(target, roll);
  assert.equal(r(40, 41).key, "close");
  assert.equal(r(40, 42).key, "close");
  assert.equal(r(40, 43).key, "marginalFailure");
  assert.equal(r(40, 44).key, "marginalFailure");
  assert.equal(r(40, 45).key, "acceptableFailure");
  assert.equal(r(40, 49).key, "acceptableFailure");
  assert.equal(r(40, 50).key, "failure");
  assert.equal(r(40, 59).key, "failure");
  assert.equal(r(40, 59).stress, 0);
  assert.equal(r(40, 60).key, "badFailure");
  assert.equal(r(40, 60).stress, 1);
  assert.equal(r(40, 69).key, "badFailure");
  assert.equal(r(40, 70).key, "epicFailure");
  assert.equal(r(40, 70).stress, 2);
  assert.equal(r(40, 80).key, "legendaryFailure");
  assert.equal(r(40, 80).stress, 3);
  assert.equal(r(40, 99).key, "legendaryFailure");
  assert.equal(r(20, 99).key, "catastrophicFailure");
  assert.equal(r(20, 99).stress, 4);
});

test("a failure is never a success", () => {
  for ( let roll = 2; roll <= 99; roll++ ) {
    const res = resolveRoll(50, roll);
    assert.equal(res.success, res.margin >= 0, `roll ${roll}`);
  }
});

test("natural 01 and 100 override the margin, on the D100 alone", () => {
  const hit = resolveRoll(-30, 1);
  assert.equal(hit.key, "criticalSuccess");
  assert.equal(hit.success, true);
  assert.equal(hit.stress, -5);
  const fumble = resolveRoll(500, 100);
  assert.equal(fumble.key, "criticalFailure");
  assert.equal(fumble.success, false);
  assert.equal(fumble.break.triggered, true);
  assert.equal(fumble.break.automatic, true);
});

test("results are JSON-safe (stored in chat message flags)", () => {
  for ( const roll of [1, 2, 50, 99, 100] ) {
    const r = resolveRoll(-500, roll, {stressDice: [3, 4], tier: tier("cat3")});
    assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
  }
});

/* ---------- Stress dice and Breaks ---------- */

test("stress dice are subtracted from the D100", () => {
  const r = resolveRoll(50, 60, {stressDice: [4, 3], tier: tier("cat3")});
  assert.equal(r.stressSum, 7);
  assert.equal(r.roll, 53);
  assert.equal(r.margin, -3);
  assert.equal(r.d100, 60);
});

test("stress dice can turn a miss into a hit", () => {
  assert.equal(resolveRoll(50, 55).success, false);
  assert.equal(resolveRoll(50, 55, {stressDice: [6], tier: tier("cat2")}).success, true);
});

test("CAT-2 breaks on a 10 but the roll does not fail", () => {
  const r = resolveRoll(60, 20, {stressDice: [10], tier: tier("cat2")});
  assert.equal(r.break.triggered, true);
  assert.equal(r.break.forcesFailure, false);
  assert.equal(r.success, true);
  assert.equal(resolveRoll(60, 20, {stressDice: [9], tier: tier("cat2")}).break.triggered, false);
});

test("CAT-3 breaks on 9-10 and the roll fails", () => {
  const r = resolveRoll(90, 10, {stressDice: [9, 2], tier: tier("cat3")});
  assert.equal(r.break.triggered, true);
  assert.equal(r.break.forcesFailure, true);
  assert.equal(r.success, false);
  assert.equal(r.key, "brokenFailure");
  assert.equal(r.stress, 0);
  assert.equal(resolveRoll(90, 10, {stressDice: [8, 2], tier: tier("cat3")}).break.triggered, false);
});

test("CAT-4 breaks on 8-10 and CAT-5 on 7-10", () => {
  assert.equal(resolveRoll(90, 10, {stressDice: [8, 1, 1], tier: tier("cat4")}).break.triggered, true);
  assert.equal(resolveRoll(90, 10, {stressDice: [7, 1, 1], tier: tier("cat4")}).break.triggered, false);
  assert.equal(resolveRoll(90, 10, {stressDice: [7, 1, 1, 1], tier: tier("cat5")}).break.triggered, true);
  assert.equal(resolveRoll(90, 10, {stressDice: [6, 1, 1, 1], tier: tier("cat5")}).break.triggered, false);
});

test("a roll that already failed is not changed by a forced-failure Break", () => {
  const r = resolveRoll(10, 90, {stressDice: [10, 1], tier: tier("cat3")});
  assert.equal(r.success, false);
  assert.equal(r.break.triggered, true);
  assert.equal(r.break.forcesFailure, false);
  assert.notEqual(r.key, "brokenFailure");
});

test("a natural 01 still succeeds despite a stress Break", () => {
  const r = resolveRoll(10, 1, {stressDice: [10, 10], tier: tier("cat3")});
  assert.equal(r.key, "criticalSuccess");
  assert.equal(r.success, true);
  assert.equal(r.break.triggered, true);
});

test("no stress tier means no Break", () => {
  assert.equal(resolveRoll(50, 20).break.triggered, false);
  assert.equal(resolveRoll(50, 20, {stressDice: [], tier: tier("cat1")}).break.triggered, false);
});

test("stress tiers by stress value", () => {
  assert.equal(stressTier(0).key, "cat1");
  assert.equal(stressTier(10).key, "cat1");
  assert.equal(stressTier(11).key, "cat2");
  assert.equal(stressTier(30).key, "cat2");
  assert.equal(stressTier(31).key, "cat3");
  assert.equal(stressTier(80).key, "cat4");
  assert.equal(stressTier(250).key, "cat5");
  assert.equal(stressTier(250).dice, 4);
});

/* ---------- Skill ratings, improvement and recovery ---------- */

test("skill ratings", () => {
  assert.equal(skillRating(0), "unqualified");
  assert.equal(skillRating(25), "trainee");
  assert.equal(skillRating(50), "qualified");
  assert.equal(skillRating(120), "authority");
});

test("skill improvement adds the die roll and the INT DM", () => {
  assert.deepEqual(skillImprovement({level: 40, roll: 3, intDM: 2}), {from: 40, to: 45, gain: 5, raw: 5, capped: false});
});

test("skill improvement is capped at 100 and never negative", () => {
  const capped = skillImprovement({level: 98, roll: 4, intDM: 3});
  assert.equal(capped.to, 100);
  assert.equal(capped.gain, 2);
  assert.equal(capped.capped, true);
  const penalty = skillImprovement({level: 40, roll: 2, intDM: -6});
  assert.equal(penalty.to, 40);
  assert.equal(penalty.gain, 0);
});

test("attribute recovery: a small roll takes points off the depleted amount", () => {
  assert.deepEqual(resolveRecovery({value: 60, spent: 7, roll: 3}), {value: 60, spent: 4, restored: 3, gained: 0});
});

test("attribute recovery: an exact roll restores fully with no gain", () => {
  assert.deepEqual(resolveRecovery({value: 60, spent: 3, roll: 3}), {value: 60, spent: 0, restored: 3, gained: 0});
});

test("attribute recovery: a roll above the depleted amount restores and adds the whole roll", () => {
  assert.deepEqual(resolveRecovery({value: 60, spent: 2, roll: 4}), {value: 62, spent: 0, restored: 2, gained: 2});
});

test("attribute recovery with nothing depleted does nothing", () => {
  assert.deepEqual(resolveRecovery({value: 60, spent: 0, roll: 4}), {value: 60, spent: 0, restored: 0, gained: 0});
});
