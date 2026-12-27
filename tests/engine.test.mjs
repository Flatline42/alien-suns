import {test, describe} from "node:test";
import assert from "node:assert/strict";
import {
  applyStress, attributeDM, breakConsequence, clampSpend, difficultyMod, painFromDamage, parseModifiers,
  resolveRecovery, resolveRoll, skillImprovement, skillRating, spendableAttributes, stressTier, targetNumber
} from "../module/rolls/engine.mjs";

// These tests do not need the web companion app. tests/oracle.test.mjs compares the same engine with the app.

describe("attribute DM", () => {
  test("known values", () => {
    assert.equal(attributeDM(0), -10);
    assert.equal(attributeDM(1), -9);
    assert.equal(attributeDM(50), 0);
    assert.equal(attributeDM(95), 9);
    assert.equal(attributeDM(99), 10);
    assert.equal(attributeDM(100), 11);
    assert.equal(attributeDM(101), 12);
    assert.equal(attributeDM(120), 15);
    assert.equal(attributeDM(121), 20);
  });
});

describe("target number", () => {
  test("difficulty roll", () => {
    const t = targetNumber({base: 50, dm: 3, difficulty: difficultyMod("hard"), modifiers: 5, spend: 4, pain: 6});
    assert.equal(t.total, 50 + 3 - 30 + 5 + 4 - 6);
  });

  test("opposed roll includes your attribute DM and still takes the other modifiers", () => {
    const t = targetNumber({mode: "opposed", base: 60, dm: 2, opposing: 55, difficulty: -10, modifiers: 3, spend: 1, pain: 2});
    assert.equal(t.total, 50 + 60 + 2 - 55 - 10 + 3 + 1 - 2);
    assert.equal(t.opposedBase, 50);
  });

  test("modifier text", () => {
    assert.equal(parseModifiers("5, -2"), 3);
    assert.equal(parseModifiers("+5 -3 x"), 2);
    assert.equal(parseModifiers(""), 0);
  });

  test("pain is two per HP lost", () => {
    assert.equal(painFromDamage(0), 0);
    assert.equal(painFromDamage(5), 10);
  });
});

describe("stress", () => {
  test("categories by value", () => {
    assert.equal(stressTier(0).key, "cat1");
    assert.equal(stressTier(24).key, "cat1");
    assert.equal(stressTier(25).key, "cat2");
    assert.equal(stressTier(50).key, "cat3");
    assert.equal(stressTier(75).key, "cat4");
    assert.equal(stressTier(99).key, "cat4");
    assert.equal(stressTier(100).key, "cat5");
  });

  test("stress stays between 0 and 100 and flags a Breaking Point", () => {
    assert.deepEqual(applyStress(3, -5), {value: 0, delta: -3, breakingPoint: false});
    assert.deepEqual(applyStress(98, 4), {value: 100, delta: 2, breakingPoint: true});
    assert.equal(applyStress(100, 3).breakingPoint, false);
  });
});

describe("resolving a roll", () => {
  const cat1 = stressTier(0);

  test("margin tiers and their stress", () => {
    const r = resolveRoll(80, 10);                               // margin 70
    assert.equal(r.key, "legendarySuccess");
    assert.equal(r.stress, -2);
    assert.equal(resolveRoll(50, 10).key, "goodSuccess");        // margin 40
    assert.equal(resolveRoll(50, 10).stress, 0);
    assert.equal(resolveRoll(55, 10).stress, -1);                // margin 45, Great Success
  });

  test("tier boundaries", () => {
    const at = margin => resolveRoll(50 + margin, 50).key;       // roll 50, so margin = target - 50
    assert.equal(at(61), "legendarySuccess");
    assert.equal(at(60), "greatSuccess");
    assert.equal(at(41), "greatSuccess");
    assert.equal(at(40), "goodSuccess");
    assert.equal(at(21), "success");
    assert.equal(at(11), "acceptable");
    assert.equal(at(6), "marginal");
    assert.equal(at(5), "almost");
    assert.equal(at(0), "almost");
    assert.equal(at(-1), "close");
    assert.equal(at(-3), "marginalFailure");
    assert.equal(at(-5), "acceptableFailure");
    assert.equal(at(-10), "failure");
    assert.equal(at(-20), "badFailure");
    assert.equal(at(-30), "epicFailure");
    assert.equal(at(-40), "legendaryFailure");
    assert.equal(at(-60), "catastrophicFailure");
  });

  test("failures add stress from Bad Failure down", () => {
    const stressAt = margin => resolveRoll(50 + margin, 50).stress;
    assert.equal(stressAt(-19), 0);                 // Failure
    assert.equal(stressAt(-20), 1);                 // Bad Failure
    assert.equal(stressAt(-30), 2);                 // Epic Failure
    assert.equal(stressAt(-40), 3);                 // Legendary Failure
    assert.equal(stressAt(-60), 4);                 // Catastrophic Failure
  });

  test("natural 01 is a success worth -3 stress, whatever the target", () => {
    const r = resolveRoll(-50, 1);
    assert.equal(r.success, true);
    assert.equal(r.key, "criticalSuccess");
    assert.equal(r.stress, -3);
  });

  test("natural 100 always fails and is always a Break", () => {
    const r = resolveRoll(200, 100);
    assert.equal(r.success, false);
    assert.equal(r.break.triggered, true);
    assert.equal(r.break.automatic, true);
    assert.equal(r.break.count, 1);
  });

  test("stress dice come off the D100, never below 1", () => {
    const r = resolveRoll(40, 12, {stressDice: [9, 8], tier: stressTier(55)});
    assert.equal(r.roll, 1);
    assert.equal(r.margin, 39);
  });

  test("a stress die at the Break number is a Break; below it is not", () => {
    const tier = stressTier(30);                         // CAT-2: Break on a 10
    assert.equal(resolveRoll(60, 50, {stressDice: [9], tier}).break.triggered, false);
    const r = resolveRoll(60, 50, {stressDice: [10], tier});
    assert.equal(r.break.triggered, true);
    assert.equal(r.success, true);                       // CAT-2: the roll still counts
    assert.equal(r.break.forcesFailure, false);
  });

  test("from CAT-3 a Break fails a roll that would have succeeded", () => {
    const tier = stressTier(60);                         // CAT-3: Break on 9 or 10
    const r = resolveRoll(90, 50, {stressDice: [9, 1], tier});
    assert.equal(r.success, false);
    assert.equal(r.key, "brokenFailure");
    assert.equal(r.wouldBe, "greatSuccess");
    assert.equal(r.stress, 0);
    assert.equal(r.break.forcesFailure, true);
  });

  test("a natural 01 keeps its success even when stress dice break", () => {
    const r = resolveRoll(60, 1, {stressDice: [10, 10], tier: stressTier(60)});
    assert.equal(r.success, true);
    assert.equal(r.break.triggered, true);
    assert.equal(r.break.count, 2);
    assert.equal(r.break.forcesFailure, false);
  });

  test("the number of broken dice is counted", () => {
    const r = resolveRoll(10, 50, {stressDice: [8, 9, 10, 1], tier: stressTier(100)});   // CAT-5: Break on 7+
    assert.equal(r.break.count, 3);
    assert.equal(breakConsequence(r.break.count).condition, "serious");
  });

  test("the result is safe to store (no infinities)", () => {
    const r = resolveRoll(0, 99);
    assert.doesNotThrow(() => JSON.stringify(r));
    assert.equal(JSON.parse(JSON.stringify(r)).key, "catastrophicFailure");
  });
});

describe("spending attributes", () => {
  test("which attributes", () => {
    assert.deepEqual(spendableAttributes("str").sort(), ["intu", "str"]);
    assert.deepEqual(spendableAttributes("emp", true).sort(), ["conv", "emp", "intu"]);
    assert.deepEqual(spendableAttributes("aware").sort(), ["aud", "intu", "opt", "st", "tact"]);
  });

  test("limits", () => {
    assert.deepEqual(clampSpend({str: 8, intu: 8}, {str: 50, intu: 50}), {str: 8, intu: 2});
    assert.deepEqual(clampSpend({str: 9}, {str: 4}), {str: 4});
    assert.deepEqual(clampSpend({str: -3, intu: 1.9}, {str: 50, intu: 50}), {intu: 1});
  });
});

describe("improvement and recovery", () => {
  test("skill improvement adds the die and the INT DM, never below 0, to 100", () => {
    assert.equal(skillImprovement({level: 40, roll: 3, intDM: 2}).to, 45);
    assert.equal(skillImprovement({level: 40, roll: 1, intDM: -6}).to, 40);
    assert.equal(skillImprovement({level: 98, roll: 4, intDM: 5}).to, 100);
  });

  test("recovery needs the running sum to pass what was spent", () => {
    let r = resolveRecovery({value: 50, spent: 6, regained: 0, roll: 3});
    assert.deepEqual([r.restored, r.spent, r.regained, r.value], [false, 6, 3, 50]);
    r = resolveRecovery({value: 50, spent: 6, regained: r.regained, roll: 3});    // sum 6, not more than 6
    assert.equal(r.restored, false);
    r = resolveRecovery({value: 50, spent: 6, regained: r.regained, roll: 2});    // sum 8 > 6
    assert.deepEqual([r.restored, r.spent, r.regained, r.value, r.gained], [true, 0, 0, 52, 2]);
  });

  test("a single big roll restores and adds the difference", () => {
    const r = resolveRecovery({value: 60, spent: 1, regained: 0, roll: 4});
    assert.deepEqual([r.restored, r.value], [true, 63]);
  });

  test("skill ratings", () => {
    assert.equal(skillRating(0), "unqualified");
    assert.equal(skillRating(51), "certified");
    assert.equal(skillRating(100), "authority");
  });
});
