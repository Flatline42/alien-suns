import {test} from "node:test";
import assert from "node:assert/strict";
import {attributeDM, parseModifiers, resolveRoll, skillRating, stressTier, targetNumber} from "../module/rolls/engine.mjs";

test("attribute DM follows the rulebook table", () => {
  const table = {0: -10, 5: -9, 10: -8, 25: -5, 40: -2, 45: -1, 50: 0, 55: 1, 65: 3, 100: 10, 105: 11, 125: 15};
  for ( const [value, dm] of Object.entries(table) ) assert.equal(attributeDM(Number(value)), dm, `value ${value}`);
});

test("attribute DM rounds up between rows and is capped", () => {
  assert.equal(attributeDM(46), 0);
  assert.equal(attributeDM(51), 1);
  assert.equal(attributeDM(-5), -10);
  assert.equal(attributeDM(200), 15);
});

test("rulebook worked example: STR 45, Challenging", () => {
  const t = targetNumber({base: 45, dm: attributeDM(45), difficulty: -15});
  assert.equal(t.total, 29);
});

test("target number includes modifiers, spend and pain", () => {
  const t = targetNumber({base: 40, dm: 2, difficulty: -10, modifiers: 3, spend: 5, pain: 4});
  assert.equal(t.total, 36);
});

test("parseModifiers", () => {
  assert.equal(parseModifiers("1, -2"), -1);
  assert.equal(parseModifiers("+5 -3"), 2);
  assert.equal(parseModifiers(""), 0);
  assert.equal(parseModifiers("abc"), 0);
  assert.equal(parseModifiers(4), 4);
});

test("roll equal to target succeeds (marginal)", () => {
  const r = resolveRoll(29, 29);
  assert.equal(r.success, true);
  assert.equal(r.key, "marginalSuccess");
});

test("success tiers by margin", () => {
  assert.equal(resolveRoll(60, 55).key, "marginalSuccess");
  assert.equal(resolveRoll(60, 52).key, "acceptableSuccess");
  assert.equal(resolveRoll(60, 45).key, "success");
  assert.equal(resolveRoll(60, 35).key, "goodSuccess");
  assert.equal(resolveRoll(60, 25).key, "greatSuccess");
  assert.equal(resolveRoll(60, 15).key, "incredibleSuccess");
  assert.equal(resolveRoll(260, 5).key, "legendarySuccess");
});

test("failure tiers and stress", () => {
  assert.equal(resolveRoll(40, 41).key, "softFail");
  assert.equal(resolveRoll(40, 44).key, "nearMiss");
  assert.equal(resolveRoll(40, 65).key, "failure");
  assert.equal(resolveRoll(40, 65).stress, 0);
  assert.equal(resolveRoll(40, 70).key, "badFailure");
  assert.equal(resolveRoll(40, 75).key, "badFailure");
  assert.equal(resolveRoll(40, 75).stress, 1);
  assert.equal(resolveRoll(90, 99).key, "marginalFailure");
  const epic = resolveRoll(5, 90);
  assert.equal(epic.key, "epicFailure");
  assert.equal(epic.stress, 2);
});

test("legendary failure at margin -200 or lower", () => {
  const r = resolveRoll(-150, 60);
  assert.equal(r.key, "legendaryFailure");
  assert.equal(r.stress, 3);
  assert.equal(r.fumble, "maybe");
});

test("natural 01 and 100 override the margin", () => {
  const hit = resolveRoll(-30, 1);
  assert.equal(hit.key, "criticalSuccess");
  assert.equal(hit.success, true);
  assert.equal(hit.stress, -3);
  const fumble = resolveRoll(500, 100);
  assert.equal(fumble.key, "criticalFailure");
  assert.equal(fumble.success, false);
  assert.equal(fumble.fumble, "required");
});

test("stress tiers", () => {
  assert.equal(stressTier(0).key, "cat1");
  assert.equal(stressTier(10).key, "cat1");
  assert.equal(stressTier(11).key, "cat2");
  assert.equal(stressTier(80).key, "cat4");
  assert.equal(stressTier(250).key, "cat5");
});

test("skill ratings", () => {
  assert.equal(skillRating(0), "unqualified");
  assert.equal(skillRating(25), "trainee");
  assert.equal(skillRating(50), "qualified");
  assert.equal(skillRating(120), "authority");
});

test("results are JSON-safe (stored in chat message flags)", () => {
  for ( const roll of [1, 2, 50, 99, 100] ) {
    const r = resolveRoll(-500, roll);
    assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
  }
});
