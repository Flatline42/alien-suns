/**
 * Differential tests for attacks and damage: our combat rules against the web companion app, with the same dice.
 * They skip themselves when the app is not on this machine.
 */
import {test, describe} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {appPath, loadApp} from "./oracle/load-app.mjs";
import {appCharacter, between, pick, rng} from "./oracle/fixtures.mjs";
import {CONDITIONS, QUALITIES, RESULT_TIERS} from "../module/config/rules.mjs";
import {attackDamage, attackMishap, clubWeapon, isClubbed, attackModifiers, attackSkillNames, bestAttackSkill, hitPoints, reload, roundsFired} from "../module/rules/combat.mjs";
import {armorClassLevel, wearCondition} from "../module/rules/gear.mjs";
import {attributeDM, resolveRoll, stressTier} from "../module/rolls/engine.mjs";
import {hitLocation} from "../module/rules/body.mjs";

const level0 = (ch, name) => ch.skills.find(k => k.n === name).v;
const plain = value => JSON.parse(JSON.stringify(value));
const app = appPath ? loadApp() : null;
const options = {skip: app ? false : "the web companion app is not on this machine"};
const weapons = JSON.parse(fs.readFileSync(new URL("../data/reference/weapons.json", import.meta.url), "utf8"));

const conditionName = key => app.Engine.CONDS[CONDITIONS.findIndex(c => c.key === key)];
const qualityName = key => app.Engine.QUALS[QUALITIES.findIndex(q => q.key === key)];
const AMMO_NAMES = ["9mm FMJ", "5.56mm AP", "5.56mm API", "12ga Flechette", "9mm SP", "Gauss", "APFSDS", "7.62mm BT", "9mm JHP", "Slug", "Buck"];

/** Dice for the app: the given ones in order, then a steady stream (Break tables ask for more after a natural 100). */
function giveDice(Engine, dice) {
  const queue = dice.map(([face, sides]) => (face - 0.5) / sides);
  Engine.seed(() => queue.length ? queue.shift() : 0.37);
}

/** One random weapon in the app's shape and in ours. */
function randomWeapon(rand) {
  const entry = pick(rand, weapons);
  const quality = pick(rand, QUALITIES).key, condition = pick(rand, CONDITIONS.slice(0, 10)).key;
  const gun = entry.k === "gun";
  const loaded = gun ? (rand() < 0.5 ? pick(rand, entry.ammo) : pick(rand, AMMO_NAMES)) : "";
  const rounds = gun ? between(rand, 0, entry.mag + 1) : 0;
  const automatic = rand() < 0.5;
  const appItem = app.Effects.build({t: "weapon", x: entry}, {q: qualityName(quality), c: conditionName(condition)});
  appItem.id = "w1";
  if ( gun ) { appItem.w.load = loaded; appItem.w.in = rounds; appItem.w.auto = automatic ? 1 : 0; }
  const ours = {
    name: entry.n, kind: entry.k, size: entry.size, thrown: !!entry.thr, ranges: entry.rng ?? [], condition, quality, loaded, rounds,
    damage: entry.dmg, class: String(entry.cl), damageType: gun ? "" : entry.type, skills: gun ? (appItem.w.sk ? ["HWFT: Heavy Weapons Firearms Training"] : []) : [...entry.skill]
  };
  return {entry, appItem, ours};
}

describe("attacks match the app", options, () => {
  test("which skill an attack uses", () => {
    const rand = rng(3);
    for ( let n = 0; n < 300; n++ ) {
      const unarmed = rand() < 0.2;
      const {appItem, ours} = randomWeapon(rand);
      const names = unarmed ? attackSkillNames(null) : attackSkillNames(ours);
      const pool = [...names, "Zero-G Operations", "Computers"].filter(() => rand() < 0.5);
      const owned = pool.map(name => ({name, level: between(rand, 5, 90), dm: between(rand, -3, 8), attr: "Strength"}));
      const ch = appCharacter({attr: {str: 50}});
      ch.skills = owned.map(s => ({n: s.name, v: s.level, a: "Strength", c: "x"}));
      // The app reads the DM from the attribute: give each skill an attribute with the wanted DM.
      owned.forEach((s, i) => { const attr = ["Strength", "Dexterity", "Agility", "Stamina"][i % 4]; ch.skills[i].a = attr; });
      const attrs = ["Strength", "Dexterity", "Agility", "Stamina"];
      ch.skills.forEach((s, i) => { owned[i].dm = app.Engine.dm(ch.attr[attrs[i % 4]]); });
      const expected = app.Play.skillFor(ch, unarmed ? "hth" : appItem);
      const got = bestAttackSkill(owned, unarmed ? null : ours);
      assert.equal(got?.name ?? null, expected?.n ?? null, `case ${n}`);
    }
  });

  test("the whole attack: target number, damage, armor, the weapon and stress, with the same dice", () => {
    const rand = rng(2024);
    let hit = 0, armoredHits = 0;
    for ( let n = 0; n < 4000; n++ ) {
      const unarmed = rand() < 0.15;
      const {entry, appItem, ours} = randomWeapon(rand);
      const weapon = unarmed ? null : ours;
      const str = between(rand, 20, 90), hpLost = rand() < 0.3 ? between(rand, 1, 6) : 0;
      const ch = appCharacter({attr: {str, dex: between(rand, 20, 80), agil: 50, sta: 50}, hpLost});
      const names = attackSkillNames(weapon);
      const skillName = pick(rand, names), level = between(rand, 5, 95);
      ch.skills = [{n: skillName, v: level, a: "Dexterity", c: "Combat"}];
      if ( !unarmed ) ch.items.push(appItem);
      const mode = weapon?.kind === "gun" ? pick(rand, ["single", "semi", "burst", "auto"]) : "single";
      const range = between(rand, 0, 9), tAR = rand() < 0.5 ? 0 : between(rand, 1, 12), tCl = between(rand, 0, 7);
      const difficulty = pick(rand, [0, 0, -10, 10, -30]);
      const spec = {
        type: "attack", skill: skillName, focus: "", weapon: unarmed ? "hth" : "w1", mode, range, loc: "r", tAR, tCl,
        diff: difficulty, gear: 0, sit: 0, pts: {}, manual: {}, apply: true
      };

      // The roll: the D100, then the hit location, then whatever a bad failure asks for.
      const d100 = rand() < 0.6 ? between(rand, 1, 45) : between(rand, 1, 100), locDie = between(rand, 1, 10), extra = between(rand, 1, 10);
      spec.manual.d100 = d100;
      giveDice(app.Engine, [[locDie, 10], [extra, 10]]);
      const appTarget = app.Play.target(ch, spec, {});
      const before = {stress: ch.stress, c: appItem.c, rounds: appItem.w?.in};
      let out;
      try { out = app.Play.roll(ch, spec, {}); } finally { app.Engine.seed(); }

      // Ours.
      const painLost = hpLost * 2;
      const attrDM = attributeDM(ch.attr.Dexterity);
      const mods = attackModifiers({weapon, range, mode});
      assert.equal(!!mods.error, !!appTarget.error, `error, case ${n}: ${mods.error} / ${appTarget.error}`);
      if ( appTarget.error ) { assert.ok(out.error, `case ${n}`); continue; }
      const total = level + attrDM + difficulty + mods.parts.reduce((t, p) => t + p.value, 0) - painLost;
      assert.equal(total, appTarget.tn, `target number, case ${n}`);
      assert.equal(out.tn, appTarget.tn);

      const result = resolveRoll(total, d100, {tier: stressTier(0)});
      assert.equal(result.attack.key, ({"Critical Hit": "criticalHit"})[out.atk] ?? result.attack.key);
      const success = result.success;
      assert.equal(success, out.ok, `success, case ${n}`);
      let stressChange = result.attack.stress;
      const weaponState = weapon ? {...weapon} : null;
      const fired = weapon?.kind === "gun" ? mods.rounds : 0;
      if ( weapon?.kind === "gun" ) weaponState.rounds = Math.max(0, weapon.rounds - fired);

      if ( success && (result.attack.unarmored > 0 || result.attack.armored > 0 || result.attack.blunt > 0 || true) ) {
        const location = hitLocation(locDie);
        const damage = attackDamage({
          weapon, hth: Math.round(str / 10), strengthDM: attributeDM(str), mode, fired, outcome: result.attack,
          target: {ar: tAR, class: tCl}
        });
        hit++;
        assert.equal(out.dmg, damage.damage, `damage, case ${n} (${entry.n}, ${mode}, AR ${tAR} class ${tCl})`);
        assert.equal(out.each, damage.each);
        assert.equal(out.hits, damage.hits);
        assert.equal(app.Engine.LOCS[app.Engine.locOf(locDie)], ["Head", "Chest", "Abdomen", "Right Arm", "Left Arm", "Right Leg", "Left Leg"][location]);
        if ( damage.armored && damage.damage ) {
          armoredHits++;
          assert.equal(out.through, damage.through, `through, case ${n}`);
          // The app says how far the armor's AR falls in its text.
          const fall = out.lines.map(l => /(?:AR falls|lowers AR) by (\d+)/.exec(l)).find(Boolean);
          assert.equal(fall ? Number(fall[1]) : 0, damage.armorLoss, `AR lost, case ${n}`);
          assert.equal(out.lines.some(l => /weapon.* against Class .* Armor: /.test(l)), damage.lowClass, `low class, case ${n}`);
        }
        else assert.equal(out.through, undefined);
      } else {
        assert.equal(out.dmg, undefined, `no damage, case ${n}`);
      }

      // What the miss does to the weapon.
      const mishap = attackMishap(result.attack, weapon?.kind === "gun" ? "gun" : "melee");
      if ( weapon ) weaponState.condition = wearCondition(weapon.condition, mishap.levels);
      if ( weapon ) assert.equal(conditionName(weaponState.condition), appItem.c, `weapon condition, case ${n}`);
      if ( weapon?.kind === "gun" ) assert.equal(weaponState.rounds, appItem.w.in, `rounds left, case ${n}`);
      assert.equal(mishap.misfire, /Misfire/.test(out.atk ?? ""), `misfire, case ${n}`);
      // A natural 100 is a Break, which asks for more dice; otherwise the attack's own stress is all that changes.
      if ( d100 !== 100 ) assert.equal(ch.stress, Math.max(0, Math.min(100, before.stress + stressChange)), `stress, case ${n}`);
    }
    assert.ok(hit > 500 && armoredHits > 100, `the test must reach damage and armor (hit ${hit}, armored ${armoredHits})`);
  });

  test("a gun used as a club: when it is one, the target number, the damage and the errors", () => {
    const rand = rng(77);
    const skills = [
      ["Boxing", "Melee"], ["Blade Weapons", "Weapons"], ["Improvised Weapons", "Weapons"], ["Archery", "Weapons"],
      ["CQFT: Close Quarters Firearms Training", "Weapons"], ["CFT: Civilian Firearms Training", "Weapons"], ["Hand to Hand", "Melee"]
    ];
    let clubs = 0, struck = 0;
    for ( let n = 0; n < 3000; n++ ) {
      const {entry, appItem, ours} = randomWeapon(rand);
      if ( entry.k !== "gun" ) continue;
      const [skillName, category] = pick(rand, skills);
      const level = between(rand, 5, 95), cq = rand() < 0.5 ? between(rand, 50, 90) : between(rand, 5, 49);
      const mode = pick(rand, ["single", "semi", "club"]), range = between(rand, 0, 9), tAR = rand() < 0.5 ? 0 : between(rand, 1, 12);
      const ch = appCharacter({attr: {str: between(rand, 20, 90), dex: 50, agil: 50, sta: 50}});
      ch.skills = [{n: skillName, v: level, a: "Dexterity", c: category}];
      if ( skillName !== skills[4][0] ) ch.skills.push({n: skills[4][0], v: cq, a: "Dexterity", c: "Weapons"});
      else ch.skills[0].v = cq;
      ch.items.push(appItem);
      const spec = {
        type: "attack", skill: skillName, focus: "", weapon: "w1", mode, range, loc: "r", tAR, tCl: between(rand, 0, 7),
        diff: 0, gear: 0, sit: 0, pts: {}, manual: {d100: between(rand, 1, 45)}, apply: true
      };
      giveDice(app.Engine, [[between(rand, 1, 10), 10], [3, 10]]);
      const appTarget = app.Play.target(ch, spec, {});
      let out;
      try { out = app.Play.roll(ch, spec, {}); } finally { app.Engine.seed(); }

      const closeQuarters = ch.skills.find(k => k.n === skills[4][0]).v;
      const clubbed = isClubbed({weapon: ours, skill: {name: skillName, category}, mode, closeQuarters});
      assert.equal(clubbed, !!app.Play.clubbed(ch, spec), `clubbed, case ${n}`);
      if ( !clubbed ) continue;
      clubs++;
      const held = clubWeapon({...ours, name: entry.n});
      const mods = attackModifiers({weapon: held, range, mode});
      assert.equal(!!mods.error, !!appTarget.error, `error, case ${n}: ${mods.error} / ${appTarget.error}`);
      if ( appTarget.error ) continue;
      const attrDM = attributeDM(ch.attr.Dexterity);
      assert.equal(level0(ch, skillName) + attrDM + mods.parts.reduce((t, p) => t + p.value, 0), appTarget.tn, `target, case ${n}`);
      if ( !out.dmg ) continue;
      struck++;
      const result = resolveRoll(appTarget.tn, spec.manual.d100, {tier: stressTier(0)});
      const damage = attackDamage({
        weapon: held, hth: 0, strengthDM: attributeDM(ch.attr.Strength), mode: "single", fired: 0, outcome: result.attack,
        target: {ar: tAR, class: spec.tCl}
      });
      assert.equal(out.dmg, damage.damage, `club damage, case ${n} (${entry.n})`);
    }
    assert.ok(clubs > 300 && struck > 100, `the test must reach clubs (${clubs}) and blows (${struck})`);
  });

  test("what a bad miss does", () => {
    const outcome = key => RESULT_TIERS.find(t => t.key === key).attack;
    // Wear follows the table: a Bad Failure loses 1 Condition Level, Epic 2, Legendary 3, Catastrophic 4.
    assert.deepEqual(attackMishap(outcome("failure"), "gun"), {levels: 0, event: "none", jam: 0, orJams: false, hardJam: false, orMisfires: false, misfire: false});
    assert.deepEqual(attackMishap(outcome("badFailure"), "gun"), {levels: 1, event: "jam", jam: -10, orJams: false, hardJam: false, orMisfires: false, misfire: false});
    assert.deepEqual(attackMishap(outcome("badFailure"), "melee"), {levels: 1, event: "none", jam: 0, orJams: false, hardJam: false, orMisfires: false, misfire: false});
    assert.deepEqual(attackMishap(outcome("badFailure"), "tool").event, "jam");
    assert.deepEqual(attackMishap(outcome("epicFailure"), "gun"), {levels: 2, event: "drop", jam: -20, orJams: true, hardJam: false, orMisfires: false, misfire: false});
    assert.equal(attackMishap(outcome("legendaryFailure"), "gun").hardJam, true);
    assert.equal(attackMishap(outcome("legendaryFailure"), "melee").event, "toss");
    const worst = attackMishap(outcome("catastrophicFailure"), "gun");
    assert.deepEqual([worst.levels, worst.event, worst.orMisfires, worst.misfire], [4, "fling", true, true]);
    assert.equal(attackMishap(outcome("catastrophicFailure"), "melee").orMisfires, false);
    // A natural 100 wears the weapon four levels and says nothing else.
    assert.deepEqual(attackMishap({key: "criticalFailure", wear: 4, jam: 0}, "gun"), {levels: 4, event: "none", jam: 0, orJams: false, hardJam: false, orMisfires: false, misfire: false});
  });

  test("rounds fired and reloading", () => {
    assert.equal(roundsFired("single", 12), 1);
    assert.equal(roundsFired("semi", 12), 1);
    assert.equal(roundsFired("burst", 12), 5);
    assert.equal(roundsFired("auto", 12), 12);
    const rand = rng(8);
    for ( let n = 0; n < 200; n++ ) {
      const mag = between(rand, 1, 40), rounds = between(rand, 0, mag), reserve = between(rand, 0, 60);
      const ch = appCharacter();
      const w = {id: "g", name: "Gun", w: {k: "gun", mag, in: rounds, load: "9mm"}};
      ch.items = [w]; ch.ammo = {"9mm": reserve};
      const text = app.Play.reload(ch, "g");
      const ours = reload({rounds, capacity: mag, reserve});
      assert.equal(w.w.in, ours.rounds); assert.equal(ch.ammo["9mm"], ours.reserve);
      assert.equal(/already full/.test(text), ours.message === "full");
      assert.equal(/No .* rounds in reserve/.test(text), ours.message === "none");
    }
  });
});
