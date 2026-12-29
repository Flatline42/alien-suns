/**
 * Reading gear out of the lines of a career page ("Vacc Suit T1", "Mechanical Kit (Reliable (Industrial), Good)",
 * "two Reliable (Military) Rations, 1D4 uses") and making the items. A port of the app's `Effects.parseGear`,
 * `findRef`, `build` and `addItem`. Pure functions, no Foundry globals; checked against the app in
 * tests/career.oracle.test.mjs.
 *
 * Items are in the app's shape (`name`, `qty`, `q`, `c`, `mass`, `price`, `d`, `mech`, `w` for weapons, `armor` for
 * armor...) and go through the importer into Foundry items, like everything else the generator makes.
 *
 * Not ported: the app also rewrites measures in descriptions to show both metric and imperial; descriptions come
 * across as they are in the data.
 */
import {nameKey, normalize} from "./skill-names.mjs";
import {rollText} from "./dice-text.mjs";
import {createFashion} from "./fashion.mjs";

/** Quality and Condition words as the app writes them. */
export const QUALITY_WORDS = [
  "Kludged", "Ad-Hoc", "Inferior", "Knock-off", "Cheap", "Standard", "Reliable (Expeditionary)", "Reliable (Industrial)",
  "Reliable (Military)", "Reliable", "High-End", "Elite", "Hi-Tech", "Experimental"
];
export const CONDITION_WORDS = ["Mint", "Pristine", "New", "Good", "Used", "Worn", "Shabby", "Malfunctioning", "Damaged", "Broken", "Ruined"];

/** Other names the pages use for items in the lists. */
const ITEM_ALIASES = {
  handheld: "mpad standard handheld", computer: "mpad standard laptop", laptop: "mpad standard laptop", desktop: "mpad standard desktop",
  terminal: "mpad standard terminal", server: "mpad standard server", bracer: "mpad standard bracer", wristband: "mpad standard wristband",
  "mpad standard computer": "mpad standard laptop", "vacc suit": "vacc suit t1", vaccsuit: "vacc suit t1",
  "t1 vaccsuit": "vacc suit t1", "t2 vaccsuit": "vacc suit t2", "t3 vaccsuit": "vacc suit t3", "combat knife": "mpad combat knife",
  "riot baton": "mpad riot baton", "general tool kit": "tool general kit", "tool kit": "tool general kit",
  "ship s coveralls": "colonial workwear", "work uniform": "colonial workwear", rations: "survival rations",
  "small backpack": "backpack small", "medium backpack": "backpack medium", "large backpack": "backpack large",
  "multi tool": "mpad multi tool", "personal workstation": "mpad standard desktop", "personal tablet": "mpad standard tablet",
  tablet: "mpad standard tablet", "lab scrubs coat": "lab scrubs coat", "standard berth voucher": "berth voucher",
  "berth vouchers": "berth voucher", "small o2 tank": "o2 tank small", "advanced combat armor": "advanced combat armor"
};

/** Armor class as a number: 0, I..VII. */
const armorClass = c => ({0: 0, I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7}[c] || 0);
const escape = word => word.replace(/[()]/g, "\\$&");

/** Put a piece on (worn or carried) or away. */
export function putOn(item, on) {
  item.stored = on ? 0 : 1;
  if ( item.armor ) item.worn = on ? 1 : 0;
  return item;
}

/**
 * @param {object} tables  `{weapons, armor, items, cards}`: data/reference lists and the careers' gear cards.
 * @param {function(number): number} d  One die.
 */
export function createGear(tables, d) {
  const index = [];
  for ( const w of tables.weapons ) index.push({k: nameKey(w.n), t: "weapon", x: w});
  for ( const a of tables.armor ) index.push({k: nameKey(a.n.replace(/\s*\([A-Z]+\)/, "")), t: "armor", x: a});
  for ( const i of tables.items ) index.push({k: nameKey(i.n), t: "item", x: i});
  const qualitiesLongestFirst = [...QUALITY_WORDS].sort((a, b) => b.length - a.length);
  const fashion = createFashion(d);
  /** The Armor class an item is worn by: some pieces were re-classed in the list and keep the class they had (`was`). */
  const tier = item => {
    const entry = tables.armor.find(a => a.n === item.name);
    return armorClass(entry?.was || item.armor.cl);
  };
  let counter = 0;
  const newId = () => `i${Date.now().toString(36)}${(counter++).toString(36)}`;

  /** What a line says about one piece of gear: its name, Quality, Condition, how many, and Uses to roll. */
  function parseGear(text) {
    let t = normalize(text).replace(/\u2502/g, "|")
      .replace(/[[(]([^()[\]|]*(?:\([^()]*\))?)\s*\|\s*([^\])|]+)[\])]/, "($1, $2)")
      .replace(/^((?:An? )?)(?:(T[123]) (Executive Armored Suit)$|(T[123]) (Executive Armored Suit)(?! T))/, "$1$3$5 $2$4")
      .replace(/Executive (T[123]) Armored Suit/, "Executive Armored Suit $1").replace(/^(Presentation|Officer's) Sidearm: /i, "")
      .replace(/\*+/g, "").replace(/^[\u2022\u27a4-]\s*/, "").replace(/\.$/, "").trim();
    let q = "", c = "", qty = 1, m;
    const full = t;
    for ( const word of qualitiesLongestFirst ) {
      if ( new RegExp(`(?:^|[^A-Za-z])${escape(word)}(?![A-Za-z])`, "i").test(t) ) { q = word; break; }
    }
    if ( !q && /knockoff/i.test(t) ) q = "Knock-off";
    if ( /naval first aid/i.test(t) ) q = "Reliable (Military)";
    const conditions = CONDITION_WORDS.join("|");
    m = new RegExp(`[(,|]\\s*(?:[^|()]*,\\s*)?(${conditions})\\b|\\b(${conditions}) Condition`, "i").exec(t);
    if ( m ) c = CONDITION_WORDS.find(x => x.toLowerCase() === (m[1] || m[2]).toLowerCase());

    let n = t.split("|")[0];
    const tier = /\bT([123])\b/.exec(n);
    n = n.replace(/\((?:Minor|Standard|Major|Regular|Full|Associate|Member|Life Member|Reliable)\)/gi, x => `<${x.slice(1, -1)}>`);
    n = n.replace(/\s*\((?:[^()]|\([^()]*\))*\).*$/, "").replace(/[;:].*$/, "").replace(/</g, "(").replace(/>/g, ")")
      .replace(/,? (?:in|with|for|from|issued|usable|subject|engraved|chipped|kept|keyed|to) .*$/i, "");
    if ( (m = /^(\d+|one|two|three|a|an|the|your)\s+/i.exec(n)) ) {
      qty = {one: 1, two: 2, three: 3, a: 1, an: 1, the: 1, your: 1}[m[1].toLowerCase()] || Number(m[1]);
      n = n.slice(m[0].length);
    }
    if ( (m = /,\s*(\d+)(?:\s*sets?)?$/.exec(n)) ) {
      qty = Number(m[1]);
      n = n.slice(0, m.index);
    }
    n = n.replace(/^(?:second|spare|your|MPAD Issue|Standard(?= Multi))\s+/i, "").replace(/^T[123] (?=Exec)/, "");
    n = n.replace(new RegExp(`^(?:(?:${QUALITY_WORDS.map(escape).join("|")}|MPAD Standard)\\s+Quality,?\\s*(?:Patched\\s*)?)`, "i"), "")
      .replace(new RegExp(`,\\s*(?:${conditions})(?: Condition)?$`, "i"), "").replace(/^(?:presentation|officer's) sidearm: /i, "")
      .replace(/,\s*signed$/, "").trim();
    m = /(\d+D\d+) uses/i.exec(t);
    return {full, n, q, c, qty, tier: tier && tier[1], uses: m ? m[1] : null, sidearm: /biosignature/i.test(t)};
  }

  /** The weapon, armor or item a name stands for, or null. */
  function findRef(name) {
    let k = nameKey(name);
    if ( ITEM_ALIASES[k] ) k = ITEM_ALIASES[k];
    const tier = /\bt ?([123])\b/.exec(k);
    if ( tier ) k = `${k.replace(/\bt ?[123]\b/g, "").replace(/ +/g, " ").trim()} t${tier[1]}`;
    let found = index.find(i => i.k === k);
    if ( found ) return found;
    found = index.filter(i => i.k.length > 6 && ` ${k} `.includes(` ${i.k} `)).sort((a, b) => b.k.length - a.k.length)[0];
    if ( found ) return found;
    if ( k.length > 6 ) found = index.filter(i => ` ${i.k} `.includes(` ${k} `)).sort((a, b) => a.k.length - b.k.length)[0];
    return found ?? null;
  }

  /** A gear card from a career page ("SPACER'S TICKET") that a name stands for, or null. */
  const singular = text => nameKey(text).replace(/s\b/g, "");
  function findCard(name) {
    const k = singular(name.replace(/\s*\(.*$/, ""));
    if ( k.length < 4 ) return null;
    const list = tables.cards.map(card => [card, singular(card.name.replace(/\s*\(.*$/, ""))]);
    return (list.find(c => singular(c[0].name) === singular(name))
      || list.find(c => c[1] === k)
      || list.find(c => c[1].length > 5 && ` ${k} `.includes(` ${c[1]} `))
      || list.find(c => k.length > 6 && c[1].startsWith(k)) || [null])[0];
  }

  /** An item made from a list entry. */
  function build(ref, o = {}) {
    const x = ref.x;
    const item = {
      id: newId(), name: o.name || x.n, qty: o.qty || 1, q: o.q || "Standard", c: o.c || "New", mass: x.mass || 0, price: x.price || 0,
      d: x.d || "", mech: x.mech || "", size: x.size || "", avail: x.avail || ""
    };
    if ( x.uses ) {
      let uses = 0;
      if ( /^\d+x\d+$/.test(x.uses) ) uses = x.uses.split("x").reduce((t, n) => t * Number(n), 1);
      else if ( /^\d*D?\d/i.test(x.uses) ) uses = Math.max(1, rollText(x.uses, d));
      else if ( /as handheld/i.test(x.uses) ) uses = 6;
      if ( uses ) {
        item.max = uses;
        item.uses = o.uses != null ? Math.min(o.uses, uses) : uses;
      }
    }
    if ( x.own || x.fixed ) item.stored = 1;
    if ( ref.t === "weapon" ) {
      item.w = x.k === "gun" ? {
        k: "gun", cl: x.cl, dmg: x.dmg, dmgT: x.dmgT, mag: x.mag, in: x.mag, rng: x.rng, rof: x.rof, rec: x.rec, ammo: x.ammo, load: x.ammo[0],
        auto: /PDW|ACR|Service Rifle|Squad Automatic/.test(x.n) ? 1 : 0, sk: /HWFT/.test(x.d || "") || /RPG|Anti-M/.test(x.n) ? "HWFT" : ""
      } : {k: "melee", cl: x.cl, dmg: x.dmg, type: x.type, thr: x.thr, sk: x.skill[0], sks: x.skill, size: x.size};
    }
    if ( ref.t === "armor" ) {
      item.armor = {cl: x.cl, ar: x.ar.slice(), dmg: [0, 0, 0, 0, 0, 0, 0], th: x.th, co: x.co, ra: x.ra, bulk: x.bulk, rd: {ra: 0, th: 0, co: 0}};
      item.worn = 0;
      item.stored = 1;
      if ( x.pow ) { item.pow = x.pow; item.powMax = x.pow; }
      if ( x.air ) { item.air = x.air; item.airMax = x.air; }
    }
    return item;
  }

  /**
   * Add what a line names to the character's items. A gun brings two spare magazines. The best armor of class II or more
   * is put on. Returns a line for the history, or null if the line names nothing.
   * @param {object} [o]  `{q, c}`: the Quality and Condition the career issues, when the line gives none. `force` is a
   *   Quality that wins over the one the line gives (see issue.mjs).
   */
  function addItem(ch, text, o = {}) {
    const p = parseGear(text);
    if ( !p.n || /^(?:you leave|(?:the )?clothes you stand in)$/i.test(p.n) ) return null;
    if ( p.uses ) p.uses = rollText(p.uses, d);
    const ref = findRef(p.n);
    let item;
    if ( ref ) {
      item = build(ref, {q: o.force || p.q || o.q, c: p.c || o.c, qty: p.qty, uses: p.uses});
      const trade = /^Tablet \(([A-Z][a-z]+)\)/.exec(p.full);
      if ( trade ) {
        item.name += ` (${trade[1]})`;
        item.mech = `Trade program: ${trade[1]}. ${item.mech}`;
      }
      if ( p.sidearm ) item.d = `${p.full}. ${item.d}`;
      else if ( /ship's coveralls|work uniform/i.test(p.n) ) item.name = p.n;
      if ( /ammun|carries|spare/i.test(p.full) ) item.d = p.full;
    } else {
      item = {
        id: newId(), name: p.n, qty: p.qty, q: o.force || p.q || o.q || "Standard", c: p.c || o.c || "Used", mass: 0, price: 0,
        d: p.full.length > p.n.length + 25 ? p.full : "", mech: ""
      };
    }
    const card = findCard(p.n);
    if ( card && !ref ) {
      item.d = card.desc || item.d;
      item.mech = card.mech;
      item.mass = parseFloat(card.mass) || 0;
      item.price = Number((/[\d,]+(?=\s*cr)/.exec(card.price) || ["0"])[0].replace(/,/g, "")) || 0;
      const uses = /^\d+$/.test(card.uses) ? Number(card.uses) : /\dD\d/i.test(card.uses) ? rollText(card.uses, d) : 0;
      if ( uses ) item.uses = item.max = uses;
    }
    if ( item.w?.k === "gun" ) ch.ammo[item.w.load] = (ch.ammo[item.w.load] || 0) + item.w.mag * 2;
    if ( item.armor && tier(item) > 1 && !/lab|uniform|dress|attire|coverall/i.test(item.name) ) {
      const current = ch.items.find(i => i.armor && i.worn && tier(i) > 1);
      if ( !current || (tier(current) < tier(item) && tier(item) < 6) ) {
        if ( current ) putOn(current, 0);
        putOn(item, 1);
      }
    }
    ch.items.push(item);
    fashion.tint(item, ch.kin);
    return `${item.name}${item.qty > 1 ? ` x${item.qty}` : ""} (${item.q}, ${item.c})`;
  }

  return {parseGear, findRef, findCard, build, addItem, tier};
}

/** Write down an asset: a name, what it is (from a gear card or the item list) and where it came from. */
export function addAsset(ch, gear, name, from) {
  const ref = gear.findRef(name), x = ref && ref.x.own ? ref.x : null, card = gear.findCard(name);
  (ch.assets ??= []).push({
    n: name, d: card ? card.desc + (card.mech ? `\n${card.mech}` : "") : x ? x.d || "" : "", price: x ? x.price : 0, from: from || ""
  });
}

