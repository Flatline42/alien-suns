/**
 * The Alien Suns roll engine. Pure functions, no Foundry globals.
 * Roll a D100 and get at or under the target number. Margin = target - roll.
 */
import {
  BREAK_CONSEQUENCES, BROKEN_FAILURE_KEY, BROKEN_FAILURE_TIER, CRITICAL_FAILURE, CRITICAL_SUCCESS, DIFFICULTIES,
  OPPOSED_BASE, PAIN_PER_HP_LOST, RESULT_TIERS, SENSE_ATTRIBUTES, SKILL_MAX, SKILL_RATINGS, SPEND_ANY_SKILL,
  SPEND_MAX_PER_ROLL, SPEND_SOCIAL_SKILL, STRESS_MAX, STRESS_TIERS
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
 * Opposed roll:    50 + (base + attribute DM) - their total + difficulty + modifiers + spent points - pain.
 *
 * @param {object} p
 * @param {"difficulty"|"opposed"} [p.mode]
 * @param {number} p.base        Skill level, or the active attribute value for an attribute check.
 * @param {number} [p.dm]        Attribute DM.
 * @param {number} [p.difficulty]
 * @param {number} [p.opposing]  Their total (opposed rolls only).
 * @param {number} [p.modifiers]
 * @param {number} [p.spend]     Attribute points spent.
 * @param {number} [p.pain]
 */
export function targetNumber({mode = "difficulty", base, dm = 0, difficulty = 0, opposing = 0, modifiers = 0, spend = 0, pain = 0}) {
  const opposed = mode === "opposed";
  const total = (opposed ? OPPOSED_BASE - opposing : 0) + base + dm + difficulty + modifiers + spend - pain;
  return {
    mode: opposed ? "opposed" : "difficulty", opposedBase: opposed ? OPPOSED_BASE : 0, base, dm, difficulty,
    opposing: opposed ? opposing : 0, modifiers, spend, pain, total
  };
}

/**
 * Pain from injuries: every point of hit-location HP lost subtracts PAIN_PER_HP_LOST from every roll.
 * @param {number} hpLost  Total HP lost across all hit locations.
 */
export function painFromDamage(hpLost) {
  return Math.max(0, Math.trunc(hpLost || 0)) * PAIN_PER_HP_LOST;
}

/** Stress tier for a stress value. */
export function stressTier(value) {
  return STRESS_TIERS.find(t => value <= t.max);
}

/** Add stress, kept between 0 and STRESS_MAX. `breakingPoint` is true when this reaches the maximum. */
export function applyStress(current, delta) {
  const value = Math.max(0, Math.min(STRESS_MAX, current + delta));
  return {value, delta: value - current, breakingPoint: value >= STRESS_MAX && current < STRESS_MAX};
}

/** What a Break brings for a number of broken dice (4 or more are all catastrophic). */
export function breakConsequence(count) {
  if ( count < 1 ) return null;
  return BREAK_CONSEQUENCES.find(c => c.count === Math.min(count, 4));
}

/**
 * Resolve a roll against a target number.
 *
 * The natural 01 / 100 is judged on the D100 alone. Stress dice are subtracted from the D100 (never below 1) to give
 * the roll that is compared with the target. Each stress die showing the tier's `breakMin` or higher is a Break. From
 * CAT-3 a Break also forces a success to fail, except a natural 01. A natural 100 is always a Break (one die, if no
 * stress die broke).
 *
 * @param {number} target
 * @param {number} d100                   1-100.
 * @param {object} [options]
 * @param {number[]} [options.stressDice] Faces of the stress dice (D10, 1-10).
 * @param {object} [options.tier]         The actor's stress tier.
 */
export function resolveRoll(target, d100, {stressDice = [], tier = null} = {}) {
  const stressSum = stressDice.reduce((a, b) => a + b, 0);
  const natural = d100 === 1 || d100 === 100;
  const roll = natural ? d100 : Math.max(1, d100 - stressSum);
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
  if ( d100 !== 100 && d100 !== 1 ) result.success = margin >= 0;

  const breakDice = tier?.breakMin ? stressDice.filter(d => d >= tier.breakMin) : [];
  const stressBreak = breakDice.length > 0;
  const automatic = d100 === 100;
  const count = stressBreak ? breakDice.length : automatic ? 1 : 0;

  let forcesFailure = false;
  if ( stressBreak && tier.failsOnBreak && result.success && d100 !== 1 ) {
    forcesFailure = true;
    const {min, ...failure} = RESULT_TIERS.find(t => t.key === BROKEN_FAILURE_TIER);
    result = {...failure, key: BROKEN_FAILURE_KEY, wouldBe: result.key};
  }

  return {
    ...result, margin, d100, stressDice: [...stressDice], stressSum, roll,
    break: {
      triggered: count > 0,
      automatic,
      byStress: stressBreak,
      dice: breakDice,
      count,
      forcesFailure,
      consequence: breakConsequence(count)
    }
  };
}

/** Rating label key for a skill level. */
export function skillRating(level) {
  return SKILL_RATINGS.find(r => level <= r.max).key;
}

/**
 * Attributes whose points may be spent on a roll for a skill.
 * The skill's own attribute, Intuition on any skill, and Conviction on Social skills. A skill that uses Awareness
 * takes points from any of the four senses.
 * @param {string} attribute  The skill's linked attribute key.
 * @param {boolean} [social]  Whether it is a Social skill.
 * @returns {string[]}
 */
export function spendableAttributes(attribute, social = false) {
  const own = attribute === "aware" ? SENSE_ATTRIBUTES : [attribute];
  return [...new Set([...own, SPEND_ANY_SKILL, ...(social ? [SPEND_SOCIAL_SKILL] : [])])];
}

/**
 * Clamp points to spend on a roll: whole numbers, none below 0, no more than SPEND_MAX_PER_ROLL in total across
 * attributes (taken in order) and no more than each attribute has left.
 * @param {Object<string, number>} wanted     Points wanted per attribute key.
 * @param {Object<string, number>} available  Points each attribute has left to spend.
 * @returns {Object<string, number>}
 */
export function clampSpend(wanted, available) {
  const out = {};
  let left = SPEND_MAX_PER_ROLL;
  for ( const [key, want] of Object.entries(wanted) ) {
    const n = Math.max(0, Math.min(left, Math.floor(Number(want) || 0), Math.max(0, available[key] ?? 0)));
    if ( n ) { out[key] = n; left -= n; }
  }
  return out;
}

/**
 * Improvement: a marked skill gains the die roll plus the INT DM, to a maximum of SKILL_MAX. The gain is never below 0.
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
 * Recovering a depleted attribute. Each interval rolls 1D4 onto a running sum for that attribute. Once the sum is
 * greater than what was spent, the attribute is restored and the whole sum is added to it, so it ends above where it
 * started. Until then nothing comes back.
 * @param {object} p
 * @param {number} p.value     The attribute's rolled value.
 * @param {number} p.spent     Points currently depleted.
 * @param {number} [p.regained] The running sum so far.
 * @param {number} p.roll      Result of the recovery die.
 */
export function resolveRecovery({value, spent, regained = 0, roll}) {
  if ( spent <= 0 ) return {value, spent: 0, regained: 0, sum: 0, restored: false, gained: 0};
  const sum = regained + roll;
  if ( sum > spent ) return {value: value + (sum - spent), spent: 0, regained: 0, sum, restored: true, gained: sum - spent};
  return {value, spent, regained: sum, sum, restored: false, gained: 0};
}
