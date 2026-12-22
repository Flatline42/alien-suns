/**
 * The Alien Suns roll engine. Pure functions, no Foundry globals.
 * Roll a D100 and get at or under the target number. Margin = target - roll.
 */
import {
  CRITICAL_FAILURE, CRITICAL_SUCCESS, DIFFICULTIES, RESULT_TIERS, SKILL_RATINGS, STRESS_TIERS
} from "../config/rules.mjs";

/**
 * Dice Modifier for an attribute value. Rulebook table: 0 = -10, then +1 per 5 points, 50 = 0, 125 = +15.
 * Values between table rows round up (the spreadsheet's behaviour: 46-50 is 0, 51-55 is +1).
 * Capped at +15, the top of the rulebook table.
 * @param {number} value
 * @returns {number}
 */
export function attributeDM(value) {
  if ( !Number.isFinite(value) ) return -10;
  return Math.max(-10, Math.min(15, Math.ceil(value / 5) - 10));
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
 * target = base + attribute DM + difficulty + modifiers + spent Intuition/Conviction - pain
 * @param {object} p
 * @param {number} p.base        Skill level, or the active attribute value for an attribute check.
 * @param {number} p.dm          Attribute DM.
 * @param {number} [p.difficulty]
 * @param {number} [p.modifiers]
 * @param {number} [p.spend]     Total Intuition + Conviction points spent.
 * @param {number} [p.pain]
 */
export function targetNumber({base, dm, difficulty = 0, modifiers = 0, spend = 0, pain = 0}) {
  const total = base + dm + difficulty + modifiers + spend - pain;
  return {base, dm, difficulty, modifiers, spend, pain, total};
}

/**
 * Resolve a D100 roll against a target number.
 * @param {number} target
 * @param {number} roll    1-100
 * @returns {{key: string, success: boolean, margin: number, stress: number, damage?: string,
 *            critical?: boolean, fumble?: string}}
 */
export function resolveRoll(target, roll) {
  const margin = target - roll;
  if ( roll === 100 ) return {...CRITICAL_FAILURE, margin};
  if ( roll === 1 ) return {...CRITICAL_SUCCESS, margin};
  // `min` is dropped: it can be -Infinity, which cannot be stored in a chat message flag.
  const {min, ...tier} = RESULT_TIERS.find(t => margin >= t.min);
  return {...tier, margin};
}

/** Stress tier for a stress value. */
export function stressTier(value) {
  return STRESS_TIERS.find(t => value <= t.max);
}

/** Rating label key for a skill level. */
export function skillRating(level) {
  return SKILL_RATINGS.find(r => level <= r.max).key;
}
