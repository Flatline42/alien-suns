/**
 * The body: hit locations, pain, Health, bleeding, and the figures worked out from attributes.
 * Pure functions, no Foundry globals. Compared with the web companion app in tests/oracle.test.mjs.
 */
import {
  ACTION_POINT_BASE, ACTION_POINT_BULK, BLEED_BOXES, BLEED_STAGES, HIT_LOCATION_BY_DIE, LOCATION_DIVISORS, LOCATIONS,
  PAIN_BANDS
} from "../config/rules.mjs";
import {ATTRIBUTE_DESCRIPTORS} from "../config/descriptors.mjs";
import {painFromDamage} from "../rolls/engine.mjs";

/** The first rung of a [limit, label] list that the value does not exceed. */
export const rung = (list, value) => list.find(([limit]) => value <= limit)[1];

/** The sheet's word for an attribute value, e.g. "Muscular". */
export const describeAttribute = (key, value) => rung(ATTRIBUTE_DESCRIPTORS[key], value);

/**
 * Build. "average": the mean of Strength, Stamina, Dexterity and Agility. "formula": (STR + STA) - AGIL.
 * @param {{str: number, sta: number, dex: number, agil: number}} a  Active attribute values.
 * @param {"average"|"formula"} [formula]
 */
export function buildValue({str, sta, dex, agil}, formula = "average") {
  return formula === "formula" ? str + sta - agil : Math.round((str + sta + dex + agil) / 4);
}

/** Maximum HP at each hit location, in LOCATIONS order. */
export function locationMaxHp(build) {
  return LOCATION_DIVISORS.map(divisor => Math.max(1, Math.round(build / divisor)));
}

/** The location a D10 lands on (index into LOCATIONS). */
export const hitLocation = die => HIT_LOCATION_BY_DIE[die - 1];

/** The pain band for a location with `left` of `max` HP. */
export function painBand(left, max) {
  return PAIN_BANDS.find(band => 100 * left <= band.max * max);
}

/**
 * Where the body stands.
 * @param {number} build
 * @param {number[]} damage  HP lost at each location.
 * @param {Object<number, number>} [limbs]  Hit Points of replaced limbs, by location index.
 */
export function bodyState(build, damage, limbs = {}) {
  // A replaced limb has Hit Points of its own.
  const max = locationMaxHp(build).map((hp, i) => limbs[i] || hp);
  const locations = LOCATIONS.map((key, i) => {
    const lost = Math.max(0, Math.trunc(damage[i] ?? 0));
    const left = max[i] - lost;
    const band = painBand(left, max[i]);
    return {key, max: max[i], lost, left, painCategory: band.category, painKey: band.key};
  });
  const lost = locations.reduce((sum, l) => sum + l.lost, 0);
  return {locations, maxTotal: max.reduce((a, b) => a + b, 0), lost, pain: painFromDamage(lost)};
}

/** Health: (STR + STA) / 10, rounded, less permanent loss. At least 1. */
export const healthMax = (str, sta, loss = 0) => Math.max(1, Math.round((str + sta) / 10) - loss);

/** Which Bleed stage a number of filled boxes is in, or "" for none. */
export function bleedStage(boxes) {
  return boxes > 0 ? BLEED_STAGES[Math.min(3, Math.ceil(boxes / 4) - 1)] : "";
}

/**
 * One round of bleeding. A Bleed N at a location fills N boxes and stops after N rounds.
 * @param {object} state
 * @param {number} state.boxes     Bleed Boxes filled so far (0-16).
 * @param {number[]} state.bleed   Bleed N at each location (0 for none).
 * @param {number[]} state.rounds  Rounds left at each location. 0 means it has not started: it will use its Bleed N.
 * @returns {{boxes: number, bleed: number[], rounds: number[], events: object[]}}
 */
export function bleedRound({boxes, bleed, rounds}) {
  const next = {boxes, bleed: [...bleed], rounds: LOCATIONS.map((_, i) => rounds[i] ?? 0), events: []};
  bleed.forEach((n, i) => {
    if ( !(n > 0) ) return;
    next.boxes = Math.min(BLEED_BOXES, next.boxes + n);
    next.rounds[i] = (next.rounds[i] || n) - 1;
    const stopped = next.rounds[i] <= 0;
    next.events.push({location: LOCATIONS[i], n, boxes: next.boxes, stage: bleedStage(next.boxes), stopped});
    if ( stopped ) next.bleed[i] = 0;
  });
  return next;
}

/**
 * Figures worked out from attributes and what is carried.
 * @param {object} p
 * @param {number} p.str @param {number} p.sta @param {number} p.agil @param {number} p.conv @param {number} p.emp
 * @param {number} [p.bulk]     Total Bulk of what is worn.
 * @param {number} [p.load]     Mass carried.
 * @param {number} [p.gravity]  Local gravity relative to standard (1 = standard).
 */
export function derivedStats({str, sta, agil, conv, emp, bulk = 0, load = 0, gravity = 1}) {
  const carry = str / (gravity || 1);
  const bulkChange = ACTION_POINT_BULK.find(([max]) => bulk <= max)[1];
  return {
    hth: Math.round(str / 10),
    walk: Math.round(agil / 10),
    tolerance: Math.max(sta, conv),
    bonds: Math.floor(emp / 10),
    carry,
    actionPoints: ACTION_POINT_BASE + bulkChange - (carry - load <= 0 ? 1 : 0)
  };
}
