/**
 * The Alien Suns roll engine. Pure functions, no Foundry globals.
 * Roll a D100 and get at or under the target number. Margin = target - roll.
 */
import {
  BROKEN_FAILURE, CRITICAL_FAILURE, CRITICAL_SUCCESS, DIFFICULTIES, OPPOSED_BASE, RESULT_TIERS, SKILL_MAX,
  SKILL_RATINGS, STRESS_TIERS
} from "../config/rules.mjs";

/**
 * Dice Modifier for an attribute value ("Attribute DMs" table).
 * 0 or less: -10. 1-5: -9, then +1 per 5 points up to 46-50: 0, 91-95: +9, 96-99: +10, 100: +11,
 * 101-105: +12 up to 116-120: +15, and over 120: +20.
 * @param {number} value
 * @returns {number}
 */
export function attributeDM(value) {
  if ( !Number.isFinite(value) || value <= 0 ) return -10;
  if ( value <= 95 ) return Math.ceil(value / 5) - 10;
  if ( value <= 99 ) return 10;
  if ( value === 100 ) return 11;
  if ( value <= 120 ) return Math.ceil((value - 100) / 5) + 11;
  return 20;
}

/**
 * Sum a free-text modifier string like "1, -2" or "+5 -3".
 * @param {string|number|null|undefined} input
 * @returns {number}
 */
export function parseModifiers(input) {
  if ( typeof input === "number" ) return Number.isFinite(input) ? input : 0;
  if ( !input ) return 0;
  return String(input).split(/[,\s]+/).filter(Boolean).reduce((sum, part) => {
    const n = Number(part);
    return sum + (Number.isFinite(n) ? n : 0);
  }, 0);
}

/** Difficulty modifier by key. */
export function difficultyMod(key) {
  return DIFFICULTIES.find(d => d.key === key)?.mod ?? 0;
}

/**
 * Compute the target number.
 *
 * Difficulty roll: base + attribute DM + difficulty + modifiers + spent points - pain.
 * Opposed roll:    50 + (your skill - their skill) + modifiers + spent points - pain.
 *                  No attribute DM and no difficulty apply to an opposed roll.
 *
 * @param {object} p
 * @param {"difficulty"|"opposed"} [p.mode]
 * @param {number} p.base        Skill level, or the active attribute value for an attribute check.
 * @param {number} [p.dm]        Attribute DM (difficulty rolls only).
 * @param {number} [p.difficulty]
 * @param {number} [p.opposing]  The opposing skill level (opposed rolls only).
 * @param {number} [p.modifiers]
 * @param {number} [p.spend]     Attribute points spent.
 * @param {number} [p.pain]
 */
export function targetNumber({mode = "difficulty", base, dm = 0, difficulty = 0, opposing = 0, modifiers = 0, spend = 0, pain = 0}) {
  if ( mode === "opposed" ) {
    const total = OPPOSED_BASE + base - opposing + modifiers + spend - pain;
    return {mode, opposedBase: OPPOSED_BASE, base, dm: 0, difficulty: 0, opposing, modifiers, spend, pain, total};
  }
  const total = base + dm + difficulty + modifiers + spend - pain;
  return {mode: "difficulty", opposedBase: 0, base, dm, difficulty, opposing: 0, modifiers, spend, pain, total};
}

/**
 * Resolve a roll against a target number.
 *
 * The natural 01 / 100 is judged on the D100 alone. Stress dice are subtracted from the D100 to give the roll that
 * is compared to the target. A stress die showing the tier's `breakMin` or higher triggers a Break. In the higher
 * stress categories the roll also fails. A natural 100 is an automatic Break.
 *
 * ASSUMPTION: a natural 01 still succeeds even if a stress Break forces other rolls to fail.
 *
 * @param {number} target
 * @param {number} d100                   1-100.
 * @param {object} [options]
 * @param {number[]} [options.stressDice] Faces of the stress dice (D10, 1-10).
 * @param {object} [options.tier]         The actor's stress tier.
 */
export function resolveRoll(target, d100, {stressDice = [], tier = null} = {}) {
  const stressSum = stressDice.reduce((a, b) => a + b, 0);
  const roll = d100 - stressSum;
  const margin = target - roll;

  // `min` is dropped: it can be -Infinity, which cannot be stored in a chat message flag.
  const tierFor = m => {
    const {min, ...rest} = RESULT_TIERS.find(t => m >= t.min);
    return rest;
  };

  let result;
  if ( d100 === 100 ) result = {...CRITICAL_FAILURE};
  else if ( d100 === 1 ) result = {...CRITICAL_SUCCESS};
  else result = tierFor(margin);

  const breakDice = tier?.breakMin ? stressDice.filter(d => d >= tier.breakMin) : [];
  const stressBreak = breakDice.length > 0;
  const automatic = d100 === 100;
  let forcesFailure = false;
  if ( stressBreak && tier.failsOnBreak && result.success && !result.critical ) {
    forcesFailure = true;
    result = {...BROKEN_FAILURE, wouldBe: result.key};
  }

  return {
    ...result, margin, d100, stressDice: [...stressDice], stressSum, roll,
    break: {
      triggered: automatic || stressBreak,
      automatic,
      byStress: stressBreak,
      dice: breakDice,
      forcesFailure
    }
  };
}

/** Stress tier for a stress value. */
export function stressTier(value) {
  return STRESS_TIERS.find(t => value <= t.max);
}

/** Rating label key for a skill level. */
export function skillRating(level) {
  return SKILL_RATINGS.find(r => level <= r.max).key;
}

/**
 * "Getting Better": a marked skill gains the die roll plus the INT DM, to a maximum of SKILL_MAX.
 * ASSUMPTION: a negative INT DM cannot reduce a skill, so the gain is never below zero.
 * @param {object} p
 * @param {number} p.level  Current skill level.
 * @param {number} p.roll   Result of the advancement die (1d4).
 * @param {number} p.intDM  The character's INT DM.
 */
export function skillImprovement({level, roll, intDM}) {
  const raw = Math.max(0, roll + intDM);
  const to = Math.min(SKILL_MAX, level + raw);
  return {from: level, to, gain: to - level, raw, capped: to - level < raw};
}

/**
 * Recovering a depleted attribute ("Getting Better"). Roll 1D4 and take it off the depleted amount. If the roll is
 * greater than the depleted amount, the attribute is fully restored and the whole roll is added to it, so it can end
 * above where it started.
 * @param {object} p
 * @param {number} p.value  The attribute's rolled value.
 * @param {number} p.spent  Points currently depleted.
 * @param {number} p.roll   Result of the recovery die.
 */
export function resolveRecovery({value, spent, roll}) {
  if ( spent <= 0 ) return {value, spent: 0, restored: 0, gained: 0};
  if ( roll > spent ) return {value: value + (roll - spent), spent: 0, restored: spent, gained: roll - spent};
  return {value, spent: spent - roll, restored: roll, gained: 0};
}
