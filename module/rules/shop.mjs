/**
 * The Gear Catalogue shop: what is for sale in each category, what it costs in a given Quality and Condition, and what
 * a purchase puts on the character. A port of the app's `Shop`. Pure functions, no Foundry globals; checked against the
 * app in tests/shop.oracle.test.mjs.
 *
 * Quality and Condition are written as the app writes them ("Reliable (Military)", "Used"). Prices are in credits: the
 * sheet shows them in the currency the player pays in, and takes the money out of that currency's balance. The app's
 * `give` is not ported: the sheet makes bought items the way the gear picker does (`gearItemData`).
 *
 * Not ported: the app's refill packs are listed and priced here (the `Refills` category), but nothing in the Foundry
 * system uses a refill pack yet, so the shop window leaves that category out (see `SHOP_CATEGORIES`).
 */
import {AMMO_DAMAGE, CONDITIONS, QUALITIES, APP_CONDITIONS, APP_QUALITIES} from "../config/rules.mjs";
import {ammoKey, armorClassLevel} from "./gear.mjs";

/**
 * Price multiplier for a Quality, and the Condition it is normally sold in. For Kludged and Ad-Hoc gear the multiplier is
 * the size of a die: the seller's price is that die's roll, in tenths of the list price.
 */
export const QUALITY = {
  "Kludged": [10, "Malfunctioning"], "Ad-Hoc": [4, "Malfunctioning"], "Inferior": [0.1, "Worn"], "Knock-off": [0.2, "Used"],
  "Cheap": [0.5, "New"], "Standard": [1, "New"], "Reliable (Expeditionary)": [1.5, "New"], "Reliable (Military)": [1.75, "Good"],
  "Reliable (Industrial)": [2, "New"], "High-End": [3, "Pristine"], "Elite": [5, "Mint"]
};

/** What each Condition does to the price. */
export const CONDITION_PRICE = {
  Mint: 1.25, Pristine: 1.1, New: 1, Good: 0.85, Used: 0.7, Worn: 0.5, Shabby: 0.35, Malfunctioning: 0.25, Damaged: 0.15,
  Broken: 0.1, Ruined: 0.05
};

/** What each Quality and Condition means, shortened from the Gear Standards document. */
const QUALITY_NOTE = {
  "Kludged": "Put together from whatever was at hand. Any failed roll leaves it Ruined.",
  "Ad-Hoc": "Handmade from mismatched parts. Any failed roll leaves it Broken.",
  "Inferior": "Handmade, without industrial standards. A failed roll lowers its Condition by 2.",
  "Knock-off": "A counterfeit made of brittle materials. A failed roll lowers its Condition by 3.",
  "Cheap": "Cheap materials and design. A Bad Failure or worse costs 2 more points of Condition.",
  "Standard": "Industry standard, made by MPAD.",
  "Reliable (Expeditionary)": "Built for survival. Ignores the first point of Condition Damage.",
  "Reliable (Military)": "Built for combat use. Ignores the first 2 points of Condition Damage.",
  "Reliable (Industrial)": "Built for heavy use. Ignores the first 3 points of Condition Damage, and goes twice as long between Condition Checks.",
  "High-End": "Brand-name goods, and fragile: takes 2 more points of Condition Damage. +15 to Looks and Social rolls when worn as an accessory among equals or below.",
  "Elite": "Made for its owner. Ignores the first point of Condition Damage. +15 to Authority, Bribery, Broker, Credibility, Diplomat, Interrogation, Intimidation, Liaison, Persuasion, Seduction and Steward, and -15 to Street Deal and Streetwise."
};
const CONDITION_NOTE = {
  Mint: "Straight from the production line.", Pristine: "Not yet shipped or put on a shelf.", New: "Factory fresh, still in its package.",
  Good: "Well kept, and works as it should.", Used: "A few scuffs and dings, otherwise fine.", Worn: "Cosmetic damage only.",
  Shabby: "Beat up and in need of maintenance, but working.", Malfunctioning: "Works, with frequent errors.",
  Damaged: "Barely works, and needs repair.", Broken: "Hardly works. Any more damage ruins it.", Ruined: "Does not work and can not be repaired."
};

const signed = n => (n >= 0 ? "+" : "") + n;

/**
 * The two notes shown under a line of the catalogue: what the Quality and the Condition do, with the modifiers that apply
 * to a weapon (damage and to hit) or an item (to rolls made with it).
 * @param {{t: string}} entry  A list entry, `t` being "weapon", "armor" or "item".
 * @returns {[string, string]}
 */
export function notes(entry, quality, condition) {
  const q = QUALITIES[APP_QUALITIES.indexOf(quality)], c = CONDITIONS[APP_CONDITIONS.indexOf(condition)];
  const weapon = entry.t === "weapon", item = entry.t === "item";
  return [
    `${quality}${weapon ? `, ${signed(q.damage)} damage` : item ? `, ${signed(q.dm)} to rolls with it` : ""}. ${QUALITY_NOTE[quality]}`,
    `${condition}${weapon ? `, ${signed(c.toHit)} to hit` : item ? `, ${signed(c.dm)} to rolls with it` : ""}. ${CONDITION_NOTE[condition]}`
  ];
}

/** The tabs' short names, where the category name is too long for a tab. */
export const TAB_NAMES = {
  "Communications & Computing": "Comms & Computers", "Survival & Environmental": "Survival / Enviro",
  "Backpacks & Mods": "Packs & Mods", "Toolkits & Hardware": "Tools & Hardware"
};

/** Every category of the catalogue, in the app's order. */
export const CATEGORIES = [
  "Communications & Computing", "Survival & Environmental", "Backpacks & Mods", "Clothing & Accessories", "Medical",
  "Toolkits & Hardware", "Armor", "Frames & Mechs", "Melee Weapons", "Firearms", "Ammunition", "Refills"
];

/** The categories the shop window offers: all but Refills, which nothing in this system uses yet. */
export const SHOP_CATEGORIES = CATEGORIES.filter(c => c !== "Refills");

const AMMO_NAMES = {
  AP: "Armor Piercing", APFSDS: "Fin-Stabilized Discarding Sabot", API: "Armor Piercing Incendiary", APIT: "Armor Piercing Incendiary Tracer",
  BT: "Boat Tail", FMJ: "Full Metal Jacket", FR: "Frangible", Gauss: "Gauss Round", HP: "Hollow Point", JHP: "Jacketed Hollow Point",
  LRN: "Lead Round Nose", SP: "Soft Point", Buck: "Buckshot shell", Slug: "Slug shell", PR: "Printed round", P: "Printed round",
  HE: "High Explosive", HEAP: "High Explosive Armor Piercing", HEAT: "High Explosive Anti-Tank"
};

/** Credits for one round: the type, twice that for a rifle round, and far more for launchers and anti-mech rifles. */
const ROUND_PRICE = {FMJ: 1, LRN: 1, P: 1, PR: 1, Buck: 2, Slug: 2, HP: 1.5, SP: 1.5, BT: 1.5, JHP: 2, FR: 2, AP: 3, API: 5, APIT: 5, Gauss: 10};
const HEAVY_ROUND_PRICE = {AP: 150, APFSDS: 150, HE: 150, HEAP: 200, HEAT: 200};
/** A pack of refills costs this share of the item's price. */
const REFILL_SHARE = 0.25;
const SUIT_REFILLS = [
  ["Refill: Suit Air", 25, "air", "Fills the Air Supply of one suit."],
  ["Refill: Suit Power", 50, "pow", "Recharges the Power Supply of one suit."]
];

/**
 * Whether the GM hands this out and the shop does not: laser weapons, Hi-Tech and Experimental gear (NOVA makes nothing
 * else), and anything issued, not sold, or with no price.
 */
export const isHeld = x => (/\blaser\b/i.test(x.n) && !!x.k) || /^NOVA\b|^RECON Field Suit/.test(x.n)
  || /issued|not sold|charter|former/i.test(x.avail || "") || !!x.own || !(x.price > 0);

/** An ammunition name split into its kind ("AP") and whether it is a pistol or a rifle round. */
function roundKind(name) {
  const rest = name.replace(/^\S*\.\d+.*? (?=[A-Z]+[pr]?$)/, ""), gun = /r$/.test(rest) ? "rifle" : /p$/.test(rest) ? "pistol" : "";
  return name === "Pr" ? {kind: "P", gun: ""} : {kind: rest.replace(/[pr]$/, ""), gun};
}

/** The kinds of ammunition for sale, the ones the character's guns take first. */
function ammunition(tables, owned) {
  const guns = tables.weapons.filter(w => w.k === "gun");
  const kinds = [...new Set(guns.filter(w => !isHeld(w)).flatMap(w => w.ammo))];
  const mine = new Set(owned?.items ? owned.items.filter(i => i.w && i.w.k === "gun").flatMap(i => i.w.ammo) : []);
  return kinds.map(name => {
    const {kind, gun} = roundKind(name), users = guns.filter(w => w.ammo.includes(name));
    const heavy = !gun && HEAVY_ROUND_PRICE[kind] && users.every(w => armorClassLevel(w.cl) >= 6);
    const damage = AMMO_DAMAGE[ammoKey(name)];
    return {
      n: name, a: name, price: heavy ? HEAVY_ROUND_PRICE[kind] : (ROUND_PRICE[kind] || 1) * (gun === "rifle" ? 2 : 1), size: heavy ? 1 : 50,
      mine: mine.has(name) ? 1 : 0,
      d: `${AMMO_NAMES[kind] || kind}${gun ? `, ${gun}` : ""}. ${AMMO_NAMES[kind] && damage && !/^P/.test(kind) ? `${damage > 0 ? "+" : ""}${damage} damage. ` : ""}`
        + `Fits: ${users.slice(0, 6).map(w => w.n).join(", ")}${users.length > 6 ? ` and ${users.length - 6} more` : ""}.`
    };
  }).sort((a, b) => b.mine - a.mine || a.n.localeCompare(b.n));
}

/** Refill packs: for suits, and one for each item that has refills. */
function refills(tables, owned) {
  const has = name => owned?.items?.some(i => i.name === name);
  const suits = SUIT_REFILLS.map(([n, price, sup, d]) => ({n, price, sup, d, mine: owned?.items?.some(i => i[`${sup}Max`]) ? 1 : 0}));
  const packs = tables.items.filter(i => i.refill && !isHeld(i)).map(i => ({
    n: `Refill: ${i.n}`, price: Math.max(5, Math.ceil(i.price * REFILL_SHARE / 5) * 5), fills: i.n,
    mass: Math.round((i.mass || 0) * REFILL_SHARE * 100) / 100, d: `Restores all Uses of one ${i.n}.`, mine: has(i.n) ? 1 : 0
  }));
  return [...suits, ...packs].sort((a, b) => b.mine - a.mine || a.n.localeCompare(b.n));
}

/**
 * Everything for sale in a category.
 * @param {{weapons: object[], armor: object[], items: object[]}} tables  The catalogue lists.
 * @param {string} category  One of CATEGORIES.
 * @param {{items: object[]}} [owned]  The character, in the app's shape, so ammunition and refills for what they own come first.
 * @returns {{t: string, x: object}[]}  `t` is "weapon", "armor", "item", "ammo" or "refill"; `x` is the list entry.
 */
export function list(tables, category, owned) {
  if ( category === "Ammunition" ) return ammunition(tables, owned).map(x => ({t: "ammo", x}));
  if ( category === "Refills" ) return refills(tables, owned).map(x => ({t: "refill", x}));
  if ( category === "Firearms" || category === "Melee Weapons" ) {
    return tables.weapons.filter(w => !isHeld(w) && (w.k === "gun") === (category === "Firearms")).map(x => ({t: "weapon", x}));
  }
  return [
    ...tables.items.filter(i => i.cat === category && !isHeld(i)).map(x => ({t: "item", x})),
    ...tables.armor.filter(i => i.cat === category && !isHeld(i)).map(x => ({t: "armor", x}))
  ];
}

/** An item by name, with the category it is in (`cat`), or null. */
export function find(tables, name, owned) {
  for ( const category of CATEGORIES ) {
    const entry = list(tables, category, owned).find(e => e.x.n === name);
    if ( entry ) return {cat: category, ...entry};
  }
  return null;
}

/**
 * What a purchase costs, in credits.
 * @param {{t: string, x: object}} entry
 * @param {{q: string, c: string, roll: number|string, qty: number|string}} options  Quality, Condition, the seller's roll
 *   (Kludged and Ad-Hoc gear only), and how many.
 * @returns {number|null}  Null while a roll is needed and has not been made.
 */
export function price(entry, options) {
  const count = Math.max(1, Math.floor(+options.qty) || 1);
  if ( entry.t === "ammo" || entry.t === "refill" ) return Math.ceil(entry.x.price * count);
  const [multiplier, usual] = QUALITY[options.q] || QUALITY.Standard;
  let factor = multiplier;
  if ( multiplier === 10 || multiplier === 4 ) {
    const roll = +options.roll;
    if ( !(roll >= 1 && roll <= multiplier) ) return null;
    factor = roll / 10;
  }
  return Math.max(1, Math.round(entry.x.price * factor * CONDITION_PRICE[options.c] / CONDITION_PRICE[usual])) * count;
}

/** Garments and bags that have a colour or pattern of their own, which the buyer may change. */
export const isWearable = entry => (entry.t === "armor" && entry.x.cat === "Clothing & Accessories") || /^(?:Backpack, |Hat|Scarf|Gloves|Belt)/.test(entry.x.n);

/** How common an item is, as the lists abbreviate it. */
const AVAILABILITY = {
  Cmn: "Common", UnCmn: "Uncommon", Uncmn: "Uncommon", XRare: "Extremely Rare", VRare: "Very Rare", UBQ: "Ubiquitous",
  VCmn: "Very Common", "V. Cmn": "Very Common", Abndnt: "Abundant"
};

/** The figures under an entry's description: weapon or armor stats, mass, Uses and availability, as one line. */
export function facts(entry) {
  const x = entry.x;
  return [
    entry.t === "weapon" ? `Class ${x.cl}, ${x.dmgT || x.dmg} DMG${x.k === "gun" ? `, magazine ${x.mag}, ${x.ammo.join(" / ")}` : `, ${x.type}`}` : "",
    entry.t === "armor" ? `Class ${x.cl}, AR ${x.ar.join("/")}, Bulk ${x.bulk}` : "",
    x.mass ? `${Math.round(x.mass * 100) / 100} kg` : "",
    x.uses && /\d/.test(x.uses) ? `Uses ${x.uses}` : "",
    x.avail ? `Availability: ${AVAILABILITY[x.avail] || x.avail}` : ""
  ].filter(Boolean).join(". ");
}
