/** Shared helpers for the tests that compare our engine with the author's web companion app. */

import {ATTRIBUTE_KEYS, ATTRIBUTE_NAMES} from "../../module/config/rules.mjs";

/** Our attribute keys and the names the app uses for them. */
export const APP_NAMES = ATTRIBUTE_NAMES;
export const KEYS = ATTRIBUTE_KEYS;
const STORED = Object.entries(APP_NAMES).filter(([k]) => !["bld", "aware"].includes(k)).map(([, v]) => v);

/** A small, fast, seedable random number generator (mulberry32), so a failing case can be replayed. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = (rand, list) => list[Math.floor(rand() * list.length)];
export const between = (rand, lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));

/** A character in the shape the app expects, with just what the roll code reads. */
export function appCharacter({attr = {}, skills = [], stress = 0, hpLost = 0, damage = null, spent = {}, regained = {}} = {}) {
  const ch = {
    attr: Object.fromEntries(STORED.map(n => [n, 50])),
    skills, talents: [], items: [], dmg: [0, 0, 0, 0, 0, 0, 0], stress, spent: {...spent}, regained: {...regained},
    injuries: [], conditions: [], hardened: [], saves: {}, ammo: {}, healthLoss: 0, healthDmg: 0, gravity: 1, buildFix: 0
  };
  for ( const [k, v] of Object.entries(attr) ) ch.attr[APP_NAMES[k]] = v;
  ch.dmg[0] = hpLost;
  if ( damage ) ch.dmg = [...damage];
  ch.bleed = 0;
  ch.bleedN = [0, 0, 0, 0, 0, 0, 0];
  return ch;
}

/**
 * Make the app's dice come out as given: one die each time it asks, in order. The app rolls with `floor(r * sides) + 1`,
 * so a face v on a die of `sides` needs r = (v - 0.5) / sides.
 * @param {object} Engine  The app's Engine module.
 * @param {Array<[number, number]>} dice  [face, sides] in the order the app will ask for them.
 */
export function feed(Engine, dice) {
  const queue = dice.map(([face, sides]) => (face - 0.5) / sides);
  Engine.seed(() => {
    if ( !queue.length ) throw new Error("The app asked for more dice than were given.");
    return queue.shift();
  });
  return () => Engine.seed();
}
