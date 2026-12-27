import {test, describe} from "node:test";
import assert from "node:assert/strict";
import {
  bleedRound, bleedStage, bodyState, buildValue, derivedStats, describeAttribute, healthMax, hitLocation, locationMaxHp,
  painBand
} from "../module/rules/body.mjs";

// These tests do not need the web companion app. tests/oracle.test.mjs compares the same code with the app.

describe("Build and hit points", () => {
  test("two ways to work out Build", () => {
    const a = {str: 60, sta: 50, dex: 40, agil: 30};
    assert.equal(buildValue(a, "average"), 45);
    assert.equal(buildValue(a, "formula"), 80);
  });

  test("hit points at each location", () => {
    assert.deepEqual(locationMaxHp(60), [6, 12, 10, 8, 8, 9, 9]);
    assert.deepEqual(locationMaxHp(1), [1, 1, 1, 1, 1, 1, 1]);
  });

  test("hit location by die", () => {
    assert.deepEqual([1, 2, 4, 5, 6, 7, 8, 9, 10].map(hitLocation), [0, 1, 1, 2, 2, 3, 4, 5, 6]);
  });
});

describe("pain", () => {
  test("bands by percent of HP left", () => {
    assert.equal(painBand(10, 10).category, 0);
    assert.equal(painBand(9, 10).category, 1);
    assert.equal(painBand(5, 10).category, 3);
    assert.equal(painBand(2, 10).category, 4);
    assert.equal(painBand(1, 10).category, 5);
    assert.equal(painBand(-3, 10).category, 5);
  });

  test("pain is two per HP lost, across every location", () => {
    const body = bodyState(60, [3, 0, 2, 0, 0, 0, 1]);
    assert.equal(body.lost, 6);
    assert.equal(body.pain, 12);
    assert.equal(body.locations[0].left, 3);
  });
});

describe("Health and derived figures", () => {
  test("Health", () => {
    assert.equal(healthMax(60, 50), 11);
    assert.equal(healthMax(60, 50, 3), 8);
    assert.equal(healthMax(1, 1, 5), 1);
  });

  test("derived figures", () => {
    const d = derivedStats({str: 60, sta: 55, agil: 45, conv: 70, emp: 39});
    assert.deepEqual(
      [d.hth, d.walk, d.tolerance, d.bonds, d.carry, d.actionPoints],
      [6, 5, 70, 3, 60, 5]
    );
  });

  test("Action Points fall with Bulk and with overloading", () => {
    const base = {str: 60, sta: 50, agil: 50, conv: 50, emp: 50};
    assert.equal(derivedStats({...base, bulk: 6}).actionPoints, 3);
    assert.equal(derivedStats({...base, bulk: 12}).actionPoints, 0);
    assert.equal(derivedStats({...base, load: 60}).actionPoints, 4);
  });

  test("the sheet's words for attributes", () => {
    assert.equal(describeAttribute("str", 80), "Muscular");
    assert.equal(describeAttribute("str", 500), "Super-Human");
  });
});

describe("bleeding", () => {
  test("stages of four boxes", () => {
    assert.deepEqual([0, 1, 4, 5, 8, 9, 12, 13, 16].map(bleedStage), ["", "light", "light", "serious", "serious", "critical", "critical", "mortal", "mortal"]);
  });

  test("a Bleed N fills N boxes a round for N rounds, then stops", () => {
    let state = {boxes: 0, bleed: [0, 2, 0, 0, 0, 0, 1], rounds: [0, 0, 0, 0, 0, 0, 0]};
    state = bleedRound(state);
    assert.equal(state.boxes, 3);
    assert.deepEqual(state.bleed, [0, 2, 0, 0, 0, 0, 0]);   // the Bleed 1 stopped
    state = bleedRound(state);
    assert.equal(state.boxes, 5);
    assert.deepEqual(state.bleed, [0, 0, 0, 0, 0, 0, 0]);
    state = bleedRound(state);
    assert.equal(state.boxes, 5);
    assert.deepEqual(state.events, []);
  });

  test("boxes stop at 16", () => {
    const state = bleedRound({boxes: 15, bleed: [4, 0, 0, 0, 0, 0, 0], rounds: [0, 0, 0, 0, 0, 0, 0]});
    assert.equal(state.boxes, 16);
  });
});
