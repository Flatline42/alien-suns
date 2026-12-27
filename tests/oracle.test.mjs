/**
 * Differential tests: our engine against the rules code of the author's web companion app.
 * They skip themselves when the app is not on this machine (see tests/oracle/load-app.mjs).
 */
import {test, describe} from "node:test";
import assert from "node:assert/strict";
import {appPath, loadApp} from "./oracle/load-app.mjs";
import {APP_NAMES, KEYS, appCharacter, between, feed, pick, rng} from "./oracle/fixtures.mjs";
import {
  BREAK_CONSEQUENCES, DIFFICULTIES, RESULT_TIERS, SKILL_RATINGS, SPEND_MAX_PER_ROLL, STRESS_TIERS
} from "../module/config/rules.mjs";
import {
  ATTRIBUTE_DESCRIPTORS, CLOTHING_FEEL, FAME_DESCRIPTORS, HEALTH_DESCRIPTORS, HEAT_DESCRIPTORS, INFAMY_DESCRIPTORS
} from "../module/config/descriptors.mjs";
import {LOCATIONS} from "../module/config/rules.mjs";
import {
  bleedRound, bleedStage, bodyState, buildValue, derivedStats, describeAttribute, healthMax, hitLocation, rung
} from "../module/rules/body.mjs";
import {
  applyStress, attributeDM, breakConsequence, clampSpend, painFromDamage, resolveRecovery, resolveRoll,
  skillImprovement, skillRating, spendableAttributes, stressTier, targetNumber
} from "../module/rolls/engine.mjs";

/** Values from the app come from another realm, so copy them before comparing. */
const plain = value => JSON.parse(JSON.stringify(value));

const app = appPath ? loadApp() : null;
const options = {skip: app ? false : "the web companion app is not on this machine"};

describe("rules tables match the app", options, () => {
  const {Engine} = app ?? {};

  test("attribute DM for every value", () => {
    for ( let v = -5; v <= 140; v++ ) assert.equal(attributeDM(v), Engine.dm(v), `value ${v}`);
  });

  test("difficulty scale", () => {
    assert.deepEqual(DIFFICULTIES.map(d => d.mod), plain(Engine.DIFF.map(d => d[1])));
  });

  test("result tiers: floors, stress and attack outcomes", () => {
    assert.equal(RESULT_TIERS.length, Engine.RESULTS.length);
    RESULT_TIERS.forEach((tier, i) => {
      const [floor, name, stress, , unarmored, armored, blunt, atkStress = 0, wear = 0, jam = 0] = Engine.RESULTS[i];
      const label = `tier ${i} (${name})`;
      assert.equal(Number.isFinite(tier.min) ? tier.min : -999, floor, label);
      assert.equal(tier.stress, stress, `${label} stress`);
      assert.equal(tier.success, floor >= 0, `${label} success`);
      assert.deepEqual(
        [tier.attack.unarmored, tier.attack.armored, tier.attack.blunt, tier.attack.stress, tier.attack.wear, tier.attack.jam],
        [unarmored, armored, blunt, atkStress, wear, jam], `${label} attack`
      );
    });
  });

  test("stress categories: boundaries, dice and Break faces", () => {
    for ( let s = 0; s <= 100; s++ ) {
      const cat = Engine.stressCat(s);
      const tier = stressTier(s);
      assert.equal(STRESS_TIERS.indexOf(tier) + 1, cat, `stress ${s}`);
      assert.equal(tier.dice, cat - 1, `stress ${s} dice`);
      assert.equal(tier.breakMin ?? 0, Engine.BREAK_ON[cat], `stress ${s} break`);
      assert.equal(tier.failsOnBreak, cat >= 3, `stress ${s} fails on break`);
    }
  });

  test("skill rating labels", () => {
    for ( let v = 0; v <= 100; v++ ) {
      const expected = Engine.level(v);
      const ours = skillRating(v);
      assert.equal(ours, SKILL_RATINGS.find(r => v <= r.max).key);
      // Compare by position in the ladder, since the app uses display names and we use keys.
      assert.equal(SKILL_RATINGS.findIndex(r => r.key === ours), Engine.LEVEL.findIndex(r => r[1] === expected), `level ${v}`);
    }
  });

  test("pain is twice the HP lost", () => {
    for ( let lost = 0; lost < 40; lost++ ) {
      const ch = appCharacter({hpLost: lost});
      assert.equal(painFromDamage(lost), Engine.derive(ch, {}).pain);
    }
  });
});

describe("skill and attribute rolls match the app", options, () => {
  const {Engine, Play} = app ?? {};
  const levels = [0, 5, 20, 35, 50, 65, 80, 95, 100, 115];

  /**
   * Build one random case, run it in the app with the dice we choose, and run it through our engine.
   * Compares the target number, the result, Break dice, stress change and what the app owes in Breaks.
   */
  function runCase(rand, label) {
    const attrKey = pick(rand, ["str", "dex", "int", "emp", "comp", "opt"]);
    const attrValue = between(rand, 1, 130);
    const level = pick(rand, levels);
    const stress = between(rand, 0, 100);
    const hpLost = rand() < 0.3 ? between(rand, 1, 12) : 0;
    const diff = pick(rand, DIFFICULTIES);
    const sit = rand() < 0.4 ? between(rand, -15, 15) : 0;
    const wantSpend = rand() < 0.4 ? between(rand, 1, 10) : 0;
    const isAttr = rand() < 0.25;
    const opposed = rand() < 0.2;
    const theirs = between(rand, 0, 120);
    const name = APP_NAMES[attrKey];

    const ch = appCharacter({
      attr: {[attrKey]: attrValue}, stress, hpLost,
      skills: isAttr ? [] : [{n: "Brawling", v: level, a: name, f: ""}]
    });
    const s = {
      type: isAttr ? "attr" : "skill", attr: name, skill: isAttr ? "" : "Brawling", focus: "", diff: diff.mod, gear: 0, sit,
      pts: wantSpend ? {[name]: wantSpend} : {}, opposed, oppValue: theirs
    };

    const tier = stressTier(stress);
    const d100 = between(rand, 1, 100);
    const stressDice = Array.from({length: tier.dice}, () => between(rand, 1, 10));

    const restore = feed(Engine, [[d100, 100], ...stressDice.map(d => [d, 10])]);
    let out;
    try { out = Play.roll(ch, s, {askBreaks: true}); } finally { restore(); }
    assert.ok(!out.error, `${label}: the app refused the roll: ${out.error}`);

    // Ours.
    // Points can only be spent on skill rolls, and no more than the attribute has.
    const spend = isAttr ? 0 : Math.min(wantSpend, attrValue);
    const target = targetNumber({
      mode: opposed ? "opposed" : "difficulty", base: isAttr ? attrValue : level, dm: attributeDM(attrValue),
      difficulty: diff.mod, opposing: theirs, modifiers: sit, spend, pain: painFromDamage(hpLost)
    });
    const result = resolveRoll(target.total, d100, {stressDice, tier});

    assert.equal(target.total, out.tn, `${label}: target number`);
    assert.equal(result.d100, out.raw, `${label}: d100`);
    assert.equal(result.roll, out.eff, `${label}: roll after stress dice`);
    assert.equal(result.success, out.ok, `${label}: success`);
    assert.equal(result.margin, out.margin, `${label}: margin`);
    assert.equal(result.break.forcesFailure, out.forced, `${label}: forced failure`);
    assert.equal(!!result.critical, out.crit !== 0, `${label}: critical`);
    assert.equal(result.break.dice.length, out.brk, `${label}: Break dice`);

    // Stress: the app has already applied it to the sheet. Replay the change with our clamp.
    const owedBreaks = plain(out.owed ?? []).filter(o => typeof o.k === "number").map(o => o.k);
    const breakCount = result.break.count;
    assert.deepEqual(breakCount ? [breakCount] : [], owedBreaks, `${label}: Breaks owed`);
    const expectedStress = applyStress(stress, result.stress).value;
    assert.equal(expectedStress, ch.stress, `${label}: stress after the roll`);
    return result;
  }

  test("2000 random rolls agree", () => {
    const rand = rng(20261227);
    const seen = new Set();
    for ( let i = 0; i < 2000; i++ ) {
      const result = runCase(rand, `case ${i}`);
      seen.add(result.key);
    }
    // Make sure the random cases actually reached the interesting outcomes.
    for ( const key of ["criticalSuccess", "criticalFailure", "brokenFailure", "legendarySuccess", "catastrophicFailure"] ) {
      assert.ok(seen.has(key), `no random case produced ${key}`);
    }
  });

  test("the hand-picked edge cases agree", () => {
    const edges = [
      // [d100, stress dice, stress]: natural 01 under a Break keeps the success; natural 100 is a Break.
      [1, [10, 10], 60], [100, [], 0], [100, [10, 10, 10], 80], [37, [9, 9], 55], [37, [10], 30], [5, [1, 1, 1, 1], 100]
    ];
    for ( const [d100, dice, stress] of edges ) {
      const ch = appCharacter({stress, skills: [{n: "Brawling", v: 60, a: "Strength", f: ""}]});
      const restore = feed(Engine, [[d100, 100], ...dice.map(d => [d, 10])]);
      let out;
      try { out = Play.roll(ch, {type: "skill", skill: "Brawling", focus: "", diff: 0, gear: 0, sit: 0, pts: {}}, {askBreaks: true}); }
      finally { restore(); }
      const result = resolveRoll(out.tn, d100, {stressDice: dice, tier: stressTier(stress)});
      assert.equal(result.success, out.ok, `d100 ${d100}, dice ${dice}`);
      assert.equal(result.break.forcesFailure, out.forced);
      assert.equal(result.break.count, (out.owed ?? []).filter(o => typeof o.k === "number").reduce((a, o) => a + o.k, 0));
    }
  });
});

describe("spending, recovery and improvement match the app", options, () => {
  const {Engine, Play, Effects} = app ?? {};

  test("which attributes can be spent on each skill", () => {
    const SOCIAL = new Set(["Social", "Art & Culture", "Vice"]);
    let compared = 0;
    for ( const ref of Effects.ref().skills ) {
      for ( const attrName of ref.a ) {
        const key = KEYS[attrName];
        if ( !key ) continue;
        const ch = appCharacter({skills: [{n: ref.n, v: 40, a: attrName, f: ""}]});
        const theirs = plain(Play.spendable(ch, {type: "skill", skill: ref.n, focus: ""})).map(n => KEYS[n]).sort();
        const ours = spendableAttributes(key, SOCIAL.has(ref.c)).sort();
        assert.deepEqual(ours, theirs, `${ref.n} via ${attrName}`);
        compared++;
      }
    }
    assert.ok(compared > 200);
  });

  test("the limit on points per roll", () => {
    assert.equal(SPEND_MAX_PER_ROLL, Play.MAXPTS);
    const ch = appCharacter({skills: [{n: "Brawling", v: 40, a: "Strength", f: ""}], attr: {str: 6, intu: 30}});
    const s = {type: "skill", skill: "Brawling", focus: "", pts: {Strength: 9, Intuition: 8}};
    const theirs = plain(Play.points(ch, s));
    const ours = clampSpend({str: 9, intu: 8}, {str: 6, intu: 30});
    assert.deepEqual(ours, {str: theirs.Strength, intu: theirs.Intuition});
  });

  test("recovery over several intervals", () => {
    const rand = rng(77);
    for ( let n = 0; n < 300; n++ ) {
      const base = between(rand, 20, 90);
      const spent = between(rand, 1, 10);
      const ch = appCharacter({attr: {str: base - spent}, spent: {Strength: spent}});
      let value = base, left = spent, regained = 0;
      for ( let step = 0; step < 6 && left > 0; step++ ) {
        const roll = between(rand, 1, 4);
        const restore = feed(Engine, [[roll, 4]]);
        try { Play.interval(ch); } finally { restore(); }
        const r = resolveRecovery({value, spent: left, regained, roll});
        ({value, spent: left, regained} = r);
        const current = ch.attr.Strength + (ch.spent.Strength || 0) * 0;
        // The app keeps the current value and the amount still depleted; we keep the rolled value and the same amount.
        assert.equal(left, ch.spent.Strength || 0, `case ${n} step ${step}: depleted`);
        assert.equal(value - left, current, `case ${n} step ${step}: attribute`);
      }
    }
  });

  test("skill improvement over every roll and INT", () => {
    for ( let level = 0; level <= 100; level += 5 ) {
      for ( const intDM of [-10, -3, 0, 4, 11] ) {
        for ( let roll = 1; roll <= 4; roll++ ) {
          const intellect = intDM === -10 ? 0 : intDM === -3 ? 35 : intDM === 0 ? 50 : intDM === 4 ? 70 : 100;
          const ch = appCharacter({attr: {int: intellect}, skills: [{n: "Brawling", v: level, a: "Strength", f: "", fail: 1}]});
          const restore = feed(Engine, [[roll, 4]]);
          try { Play.interval(ch); } finally { restore(); }
          assert.equal(skillImprovement({level, roll, intDM: attributeDM(intellect)}).to, ch.skills[0].v, `level ${level} INT ${intellect} roll ${roll}`);
        }
      }
    }
  });
});

describe("Break consequences", () => {
  test("one to four-plus dice", () => {
    assert.equal(breakConsequence(0), null);
    assert.equal(breakConsequence(1).condition, null);
    assert.equal(breakConsequence(2).condition, "minor");
    assert.equal(breakConsequence(3).condition, "serious");
    assert.equal(breakConsequence(5).catastrophic, true);
    assert.equal(BREAK_CONSEQUENCES.length, 4);
  });
});

describe("the body matches the app", options, () => {
  const {Engine, Play} = app ?? {};
  const attrKeys = ["str", "sta", "dex", "agil", "conv", "emp"];

  test("hit location by die face", () => {
    for ( let die = 1; die <= 10; die++ ) assert.equal(hitLocation(die), Engine.locOf(die), `die ${die}`);
  });

  test("Build, hit location HP, pain bands, Health and the derived figures", () => {
    const rand = rng(4242);
    for ( let n = 0; n < 1500; n++ ) {
      const attr = Object.fromEntries(attrKeys.map(k => [k, between(rand, 1, 120)]));
      const formula = rand() < 0.5 ? "average" : "formula";
      const damage = Array.from({length: 7}, () => rand() < 0.5 ? between(rand, 0, 20) : 0);
      const healthLoss = rand() < 0.3 ? between(rand, 0, 4) : 0;
      const ch = appCharacter({attr, damage});
      ch.healthLoss = healthLoss;
      const theirs = plain(Engine.derive(ch, {build: formula}));

      const build = buildValue(attr, formula);
      assert.equal(build, theirs.build, `case ${n}: build`);
      const body = bodyState(build, damage);
      assert.deepEqual(body.locations.map(l => l.max), theirs.hp, `case ${n}: max HP`);
      assert.deepEqual(body.locations.map(l => l.left), theirs.left, `case ${n}: HP left`);
      assert.equal(body.maxTotal, theirs.hpMax, `case ${n}: total HP`);
      assert.equal(body.lost, theirs.lost, `case ${n}: HP lost`);
      assert.equal(body.pain, theirs.pain, `case ${n}: pain`);
      assert.deepEqual(body.locations.map(l => l.painCategory), theirs.cat, `case ${n}: pain category`);
      assert.equal(healthMax(attr.str, attr.sta, healthLoss), theirs.healthMax, `case ${n}: Health`);
      const bulk = 0, load = 0;
      const d = derivedStats({...attr, bulk, load});
      assert.deepEqual(
        [d.hth, d.walk, d.tolerance, d.bonds, d.carry, d.actionPoints],
        [theirs.hth, theirs.walk, theirs.tol, theirs.bonds, theirs.carry, theirs.ap], `case ${n}: derived`
      );
    }
  });

  test("Action Points with worn armor and a heavy load", () => {
    const worn = bulk => ({armor: {ar: [0, 1, 1, 1, 1, 0, 0], bulk, cl: "I", dmg: []}, worn: true, mass: 0, qty: 1});
    for ( const bulk of [0, 5, 6, 7, 8, 9, 10, 11, 12, 20] ) {
      for ( const mass of [0, 20, 80] ) {
        const ch = appCharacter({attr: {str: 40, sta: 50, agil: 50, conv: 50, emp: 50}});
        ch.items = [{...worn(bulk), mass, id: "x", name: "Test"}];
        const theirs = plain(Engine.derive(ch, {}));
        const ours = derivedStats({str: 40, sta: 50, agil: 50, conv: 50, emp: 50, bulk, load: mass});
        assert.equal(ours.actionPoints, theirs.ap, `bulk ${bulk}, load ${mass}`);
      }
    }
  });

  test("bleeding over many rounds", () => {
    const rand = rng(99);
    for ( let n = 0; n < 200; n++ ) {
      const bleed = Array.from({length: 7}, () => rand() < 0.4 ? between(rand, 1, 4) : 0);
      const ch = appCharacter();
      ch.bleedN = [...bleed];
      let state = {boxes: 0, bleed: [...bleed], rounds: [0, 0, 0, 0, 0, 0, 0]};
      for ( let round = 0; round < 8; round++ ) {
        Play.bleed(ch);
        state = bleedRound(state);
        assert.equal(state.boxes, ch.bleed, `case ${n} round ${round}: boxes`);
        assert.deepEqual(state.bleed, plain(ch.bleedN), `case ${n} round ${round}: bleeds`);
        assert.equal(bleedStage(state.boxes), Play.stage(ch.bleed).toLowerCase(), `case ${n} round ${round}: stage`);
      }
    }
  });

  test("the sheet's words", () => {
    const names = Object.fromEntries(Object.entries(APP_NAMES));
    for ( const key of Object.keys(ATTRIBUTE_DESCRIPTORS) ) {
      for ( let v = -5; v <= 130; v++ ) assert.equal(describeAttribute(key, v), Engine.describe(names[key], v), `${key} ${v}`);
    }
    for ( let p = -130; p <= 130; p++ ) assert.equal(rung(HEALTH_DESCRIPTORS, p), Engine.healthName(p, 100), `health ${p}%`);
    for ( let v = 0; v <= 150; v++ ) {
      assert.equal(rung(HEAT_DESCRIPTORS, v), Engine.heatName(v), `heat ${v}`);
      assert.equal(rung(FAME_DESCRIPTORS, v), Engine.fameName(v), `fame ${v}`);
      assert.equal(rung(INFAMY_DESCRIPTORS, v), Engine.fameName(-v) , `infamy ${v}`);
    }
    for ( let b = 0; b <= 30; b++ ) assert.equal(rung(CLOTHING_FEEL, b), Engine.feel(b), `bulk ${b}`);
    assert.equal(LOCATIONS.length, Engine.LOCS.length);
  });
});
