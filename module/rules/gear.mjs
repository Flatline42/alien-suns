/**
 * Gear: condition and quality, ammunition, armor layers, load and Bulk.
 * Pure functions, no Foundry globals. Compared with the web companion app in tests/oracle.test.mjs.
 */
import {AMMO_DAMAGE, ARMOR_CLASS, CONDITIONS, LOCATIONS, QUALITIES} from "../config/rules.mjs";

const conditionIndex = key => CONDITIONS.findIndex(c => c.key === key);
const qualityIndex = key => QUALITIES.findIndex(q => q.key === key);

/** The Condition table row for a key, or the "used" row (all zeros) if the key is unknown. */
export const conditionRow = key => CONDITIONS[conditionIndex(key)] ?? CONDITIONS[4];
export const qualityRow = key => QUALITIES[qualityIndex(key)] ?? QUALITIES[5];

/**
 * An item that is worn out by `levels` Condition Levels. It stops at Ruined.
 * @returns {string} The new condition key. The same key if nothing changed.
 */
export function wearCondition(condition, levels) {
  const i = conditionIndex(condition);
  if ( i < 0 || !levels ) return condition;
  return CONDITIONS[Math.min(CONDITIONS.length - 1, i + levels)].key;
}

/** The Armor Class number for the list's Roman numeral ("III" is 3). */
export const armorClassLevel = numeral => ARMOR_CLASS[numeral] ?? 0;

/** The word an ammunition name ends with, if the lists know it ("5.56mm AP" is "AP"); otherwise full metal jacket. */
export function ammoKey(ammo) {
  const last = (ammo || "").replace(/[pr]$/, "").split(" ").pop();
  return last in AMMO_DAMAGE ? last : "FMJ";
}
export const ammoDamage = ammo => AMMO_DAMAGE[ammoKey(ammo)] ?? 0;

/**
 * The modifier an item gives to a roll made with it, split into its two causes.
 * @returns {{quality: number, condition: number, total: number}}
 */
export function itemModifier(quality, condition) {
  const q = qualityRow(quality).dm;
  const c = conditionRow(condition).dm;
  return {quality: q, condition: c, total: q + c};
}

/** Whether a piece of gear is on the character's person: worn if it is armor, otherwise not stowed away. */
/**
 * The name an item goes by, with its colour in front: "Blue" and "T-Shirt" make "Blue T-Shirt". More colour text after a
 * comma stays after the name ("Blue, with stripes" makes "Blue T-Shirt, with stripes").
 */
export function itemLabel(name, colour = "") {
  if ( !colour ) return name || "";
  const [first, ...rest] = String(colour).split(", ");
  return `${first} ${name}${rest.length ? `, ${rest.join(", ")}` : ""}`;
}

export const isCarried = item => item.armor ? !!item.worn : !item.stored;

/** Total mass of what is carried. Armor counts only while worn. */
export function carriedMass(items) {
  return items.filter(isCarried).reduce((sum, i) => sum + (Number(i.mass) || 0) * (Number(i.quantity) || 1), 0);
}

/**
 * What the armor worn gives, location by location. Layers add up.
 * Each piece: `{class, ar: number[7], damage: number[7], th, co, ra, reduced: {th, co, ra}, bulk}`.
 *  - `ar`: Armor Rating still working at the location (listed AR less the damage the layer has taken).
 *  - `damaged`: the AR that has been lost.
 *  - `class`: the highest Armor Class of a layer that covers the location.
 *  - `ra`, `th`, `co`: Radiation, Thermal and Corrosive protection: the best layer, less its own wear.
 * @param {object[]} worn
 */
export function armorState(worn) {
  const at = (piece, i) => Number(piece.ar[i]) || 0;
  const lost = (piece, i) => Number((piece.damage ?? [])[i]) || 0;
  const best = key => worn.reduce((most, w) => Math.max(most, (Number(w[key]) || 0) - (Number(w.reduced?.[key]) || 0)), 0);
  return {
    ar: LOCATIONS.map((_, i) => worn.reduce((sum, w) => sum + Math.max(0, at(w, i) - lost(w, i)), 0)),
    damaged: LOCATIONS.map((_, i) => worn.reduce((sum, w) => sum + Math.min(at(w, i), lost(w, i)), 0)),
    class: LOCATIONS.map((_, i) => worn.reduce((most, w) => at(w, i) ? Math.max(most, armorClassLevel(w.class)) : most, 0)),
    ra: best("ra"), th: best("th"), co: best("co"),
    bulk: worn.reduce((sum, w) => sum + (Number(w.bulk) || 0), 0)
  };
}

/**
 * Set the total damage taken by the armor layers at one location. The highest Class takes damage first (then the
 * higher AR), and is mended last. Damage on a layer never goes over its AR there.
 * @param {object[]} layers  Worn pieces that cover the location: `{id, class, ar, damage}` where `ar` and `damage`
 *                           are the numbers at this location.
 * @param {number} total     The total damage the layers together should show.
 * @returns {Object<string, number>}  The new damage by piece id.
 */
export function spreadLayerDamage(layers, total) {
  const covering = layers.filter(l => l.ar > 0)
    .sort((a, b) => armorClassLevel(b.class) - armorClassLevel(a.class) || b.ar - a.ar);
  let change = Math.max(0, Number(total) || 0) - covering.reduce((sum, l) => sum + (Number(l.damage) || 0), 0);
  const result = Object.fromEntries(layers.map(l => [l.id, Number(l.damage) || 0]));
  for ( const layer of change > 0 ? covering : [...covering].reverse() ) {
    const was = Number(layer.damage) || 0;
    const now = Math.max(0, Math.min(layer.ar, was + change));
    result[layer.id] = now;
    change -= now - was;
  }
  return result;
}

/**
 * Read the "Uses" the lists give an item. A number ("6"), a multiple ("6x10"), dice ("1D6+2"), "As Handheld" (6),
 * or something that is not a count ("Permanent", "N/A", empty).
 * @returns {{fixed: number}|{dice: string}|null}  Null when the item has no Uses to count.
 */
export function parseUses(text) {
  const t = String(text ?? "").trim();
  if ( /^\d+x\d+$/i.test(t) ) {
    const [a, b] = t.toLowerCase().split("x").map(Number);
    return {fixed: a * b};
  }
  if ( /^\d+$/.test(t) ) return Number(t) > 0 ? {fixed: Number(t)} : null;
  if ( /^\d*D\d+([+-]\d+)?$/i.test(t) ) return {dice: t.toUpperCase()};
  if ( /as handheld/i.test(t) ) return {fixed: 6};
  return null;
}
