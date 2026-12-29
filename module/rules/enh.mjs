/**
 * Enhancements: cybernetics, augments, bio-sculpts, gene therapy and alien grafts. What one costs a person, how one is
 * fitted during Character Generation (rebuilt after a Category 5 injury, or an Enhancement a person simply has), and what
 * the ones a character has give back: Attribute bonuses and the Hit Points of replaced limbs. Pure functions, no Foundry
 * globals. The author's own rules, in the app's `Enh` module; checked in tests/term.oracle.test.mjs and the life tests.
 *
 * A character's Enhancements are `ch.mods`, each `{id, e (the Enhancement's name), n, g (group), type, q (Quality),
 * c (Condition), on, o (choice), p (skills), emp (Empathy it cost), rb (rebuilt long ago), k (Kludged bonus)...}`.
 */
import {ENHANCEMENT_EFFECTS, SIDES} from "./enh-effects.mjs";
import {condition} from "./effects.mjs";
import {issueQuality} from "./issue.mjs";
import {rollTogether} from "./prompts.mjs";

const effects = e => ENHANCEMENT_EFFECTS[e.n] || {};
const isCyber = type => type === "HW" || type === "WW";
const HANDS = ["Cybernetic Arm", "Cybernetic Hand", "Precision Hand"];

/** The kinds of Enhancement, as they are written on a character. */
export const ENHANCEMENT_TYPES = {
  HW: "Cybernetics: Hardware", WW: "Cybernetics: Wetware", AUG: "Augment (steroid)", BIO: "Bio-Sculpt",
  GT: "Gene Therapy", AGGP: "Alien Gene Graft"
};

/**
 * THE NUMBER TO CHANGE: the DM on the save against Risk Profile that gives a randomly rolled character or NPC an
 * Enhancement.
 */
export const RANDOM_DM = -20;

/** The Attribute bonus a cybernetic's Quality adds or takes away; Kludged ones have a rolled figure of their own. */
const QUALITY_BONUS = {
  "Ad-Hoc": -10, Inferior: -8, "Knock-off": -5, Cheap: -3, Standard: 0, Reliable: 0, "High-End": 3, Elite: 5,
  "Hi-Tech": 8, Experimental: 10
};
const family = quality => /^Reliable/.test(quality) ? "Reliable" : quality;

/** The most any Attribute can reach through Enhancements. */
const ATTRIBUTE_CAP = 125;

/* -------------------------------------------- */
/*  The list                                    */
/* -------------------------------------------- */

const entryOf = (name, list) => list.find(e => e.n === name);
const entryOfMod = (mod, list) => mod.e ? entryOf(mod.e, list) : null;

/** A part that is Ruined does nothing, and neither does one that is switched off. */
const works = (mod, list) => !!entryOfMod(mod, list) && mod.on !== 0 && mod.on !== false && mod.c !== "Ruined";
const active = (ch, list) => (ch.mods || []).filter(m => works(m, list));
const having = (ch, name, list) => active(ch, list).filter(m => m.e === name);

/** An Enhancement as it is written: "Cybernetic Eye (Left)". */
export const modLabel = mod => `${mod.n}${mod.o ? ` (${mod.o})` : ""}`;

/** Whether a Kludged part (one with an Attribute bonus) has its Quality adjustment rolled rather than fixed. */
export const isKludged = (entry, quality) => quality === "Kludged" && isCyber(entry.t) && (!!effects(entry).a || !!effects(entry).pair);

const qualityAdjust = mod => family(mod.q) === "Kludged" ? Number(mod.k) || 0 : QUALITY_BONUS[family(mod.q)] || 0;
const choiceRank = mod => ["Minor", "Standard", "Major"].indexOf(mod.o);

/* -------------------------------------------- */
/*  What the ones a character has give back     */
/* -------------------------------------------- */

/** The Attribute changes of one Enhancement as it stands: `{Attribute: number}`. */
function gives(ch, mod, list) {
  const entry = entryOfMod(mod, list), fx = effects(entry), result = {};
  if ( mod.rb ) return result; // A part that replaced one lost in Character Generation gives none.
  if ( fx.eyes ) return {Optical: ({Kludged: -10, "Ad-Hoc": -5, Inferior: 0, "Knock-off": 5, Cheap: 5, Standard: 10, Reliable: 10, "High-End": 15, Elite: 20, "Hi-Tech": 25, Experimental: 25})[family(mod.q)] ?? 10};
  let bonus = typeof fx.a === "function" ? fx.a(mod.o) : fx.a || {};
  if ( mod.e === "Cybernetic Arm" && having(ch, "Reinforced Frame", list).length ) bonus = {Strength: 10};
  if ( fx.pair ) {
    // A matched pair gives its bonus once, through the weaker of the two.
    const same = having(ch, mod.e, list).filter(q => !q.rb), right = same.find(q => q.o === "Right"), left = same.find(q => q.o === "Left");
    if ( right && left ) {
      const weaker = qualityAdjust(right) <= qualityAdjust(left) ? right : left;
      if ( weaker === mod ) bonus = fx.pair;
    }
  }
  if ( fx.best && having(ch, mod.e, list).some(q => q !== mod && (choiceRank(q) > choiceRank(mod) || (choiceRank(q) === choiceRank(mod) && ch.mods.indexOf(q) < ch.mods.indexOf(mod)))) ) return result;
  for ( const name in bonus ) result[name] = bonus[name] > 0 && isCyber(entry.t) ? bonus[name] + qualityAdjust(mod) : bonus[name];
  return result;
}

/**
 * What all of a character's Enhancements add to each Attribute: `{Attribute: number}`. Only the two highest bonuses to an
 * Attribute count, penalties always do, and none goes above 125.
 */
export function enhancementBonus(ch, list) {
  const gains = {}, total = {};
  for ( const mod of active(ch, list) ) {
    const g = gives(ch, mod, list);
    for ( const name in g ) {
      if ( g[name] > 0 ) (gains[name] ??= []).push(g[name]);
      else if ( g[name] ) total[name] = (total[name] || 0) + g[name];
    }
  }
  for ( const name in gains ) total[name] = (total[name] || 0) + gains[name].sort((a, b) => b - a).slice(0, 2).reduce((sum, n) => sum + n, 0);
  for ( const name in total ) {
    const natural = Number(ch.attr[name]) || 0;
    if ( total[name] > 0 ) total[name] = Math.max(0, Math.min(total[name], ATTRIBUTE_CAP - natural));
  }
  return total;
}

/** The Hit Points of replaced limbs, by hit location index (3 and 4 arms, 5 and 6 legs). */
export function limbHitPoints(ch, list) {
  const result = {};
  for ( const mod of ch.mods || [] ) {
    const entry = entryOfMod(mod, list), fx = entry && effects(entry);
    if ( !fx || !fx.hp || !mod.o ) continue;
    const leg = /Leg/.test(mod.o) || fx.limb === "leg", left = /^Left/.test(mod.o);
    result[(leg ? 5 : 3) + (left ? 1 : 0)] = fx.hp;
  }
  return result;
}

/* -------------------------------------------- */
/*  Fitting one                                 */
/* -------------------------------------------- */

/** Why an Enhancement cannot be fitted yet, or "". */
export function whatIsNeeded(ch, entry, list) {
  const fx = effects(entry), needs = fx.req;
  if ( !needs ) return "";
  if ( needs === "cyber" ) return ch.mods.some(m => m.e && m.e !== entry.n && isCyber(entryOfMod(m, list).t)) ? "" : "Needs cybernetics to go on.";
  const fitted = ch.mods.filter(m => needs.includes(m.e)).length;
  if ( fitted >= (fx.two ? 2 : 1) ) return "";
  return fx.two ? "Needs a matched pair of cybernetic legs." : `Needs one of these first: ${needs.join(", ")}.`;
}

/** The Empathy an Enhancement costs, as dice and a fixed part: "1D10" is `{n: 1, s: 10, add: 0}`, "2" is `{n: 0, s: 0, add: 2}`. */
export function empathyLoss(entry) {
  const m = /^(\d+)(?:D(\d+)(?:\+(\d+))?)?$/.exec(entry.emp || "");
  if ( !m ) return {n: 0, s: 0, add: 0};
  return m[2] ? {n: +m[1], s: +m[2], add: +m[3] || 0} : {n: 0, s: 0, add: +m[1]};
}

let counter = 0;
const LIMB_SKILL = "Limb Proficiency";
const LIMB_SKILL_TEXT = "Control of a replacement limb. Before anything with the limb that calls for a roll, roll this first. On a failure the limb does not do what you meant, and the action fails. Walking or holding a cup is Simple, ordinary work Routine, and combat, climbing or fine work Difficult. At 50% the limb is yours and no more rolls are needed. It also rises by 1D4 for each week of daily use.";
const LIMB_ATTRIBUTE = {arm: "Dexterity", hand: "Dexterity", leg: "Agility"};

/** One Enhancement as a character carries it. */
function makeMod(entry, o = {}) {
  const fx = effects(entry);
  const mod = {
    id: `e${Date.now().toString(36)}${(counter++).toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
    e: entry.n, n: entry.n, name: entry.n, g: entry.g, type: ENHANCEMENT_TYPES[entry.t], q: o.q || "Standard", c: o.c || "New", on: 1
  };
  if ( fx.o ) mod.o = fx.o.includes(o.o) ? o.o : fx.o[0];
  if ( fx.skills ) mod.p = (o.p || []).slice(0, fx.skills);
  if ( o.look ) mod.look = o.look;
  if ( o.rb ) mod.rb = 1;
  if ( isKludged(entry, mod.q) ) mod.k = Math.max(-17, Math.min(10, +o.k || 0));
  if ( fx.uses ) mod.uses = mod.max = fx.uses;
  if ( entry.t === "AUG" ) mod.uses = mod.max = Math.max(1, Math.floor(+o.days) || 1);
  if ( fx.w ) {
    const [cl, dmg, type, size, skills] = fx.w;
    mod.w = {k: "melee", cl, dmg, type, thr: "", size, sks: skills === "hth" ? MELEE_SKILLS.slice() : skills.slice(), sk: skills === "hth" ? "Brawling" : skills[0]};
  }
  if ( o.note ) mod.note = String(o.note);
  return mod;
}
const MELEE_SKILLS = ["Hand to Hand", "Boxing", "Brawling", "Street Fighting", "Karate", "Jiu-Jitsu", "Capoeira", "Dambe"];

/**
 * Takes Empathy off for good, and brings the Bonds down with it. At 0 Empathy every Bond is broken (the people stay as
 * Contacts) and the character is a Sociopath. During generation the Condition is rolled at once.
 */
function loseEmpathy(ch, n, ctx) {
  if ( !n ) return [];
  const was = Number(ch.attr.Empathy) || 0, lines = [], now = ch.attr.Empathy = Math.max(0, was - n);
  lines.push(`Empathy ${was} to ${now}`);
  if ( now > 0 ) {
    const cut = ch.bonds.filter(b => !b.gone && Number(b.score) > now);
    for ( const b of cut ) b.score = now;
    if ( cut.length ) lines.push(`${cut.map(b => b.name || "A Bond").join(", ")}: Bond falls to ${now}`);
    return lines;
  }
  const broken = ch.bonds.filter(b => !b.gone);
  for ( const b of broken ) {
    ch.people.push({kind: "Contact", type: "", rel: b.who, note: "The Bond with them is broken.", from: "", known: b.known,
      ...(b.npc ? {npc: {...b.npc, name: b.name}} : {}), ...(b.img ? {img: b.img} : {})});
  }
  ch.bonds = ch.bonds.filter(b => b.gone);
  lines.push(`Sociopathic: ${broken.length ? "every Bond is broken, and " : ""}Companions no longer reduce Stress`);
  lines.push(condition(ch, ctx, "Serious"));
  return lines;
}

/**
 * Fit an Enhancement to a character during Character Generation, taking the Empathy it costs.
 * @param {object} o  `q` Quality, `c` Condition, `o` choice, `p` skills, `look`, `k`, `days`, `emp` (an Empathy loss already
 *   rolled), `rb` (it replaced a part lost long ago), `past` (learned long ago).
 * @returns {{m: object, lines: string[]}}
 */
export function addEnhancement(ch, name, o, ctx) {
  ch.mods ??= [];
  const entry = entryOf(name, ctx.enh), fx = effects(entry), loss = empathyLoss(entry), mod = makeMod(entry, o);
  let n = o.emp;
  if ( n == null ) n = (loss.n ? rollTogether(ctx.d, Array.from({length: loss.n}, () => ({sides: loss.s, label: `${name}: Empathy lost`})), `${name}: Empathy lost`).reduce((a, b) => a + b, 0) : 0) + loss.add;
  mod.emp = n;
  ch.mods.push(mod);
  const lines = loseEmpathy(ch, n, ctx);
  if ( fx.limb && !o.rb && !o.past ) {
    const side = mod.o ? (/Arm|Leg/.test(mod.o) ? mod.o : `${mod.o} ${fx.limb[0].toUpperCase()}${fx.limb.slice(1)}`) : "Second Pair";
    ch.skills = ch.skills.filter(s => !(s.n === LIMB_SKILL && s.f === side));
    ch.skills.push({n: LIMB_SKILL, f: side, v: 25, a: LIMB_ATTRIBUTE[/Leg/.test(side) ? "leg" : "arm"], own: 1, d: LIMB_SKILL_TEXT});
    lines.push(`${LIMB_SKILL} (${side}) starts at 25%`);
  }
  return {m: mod, lines};
}

/* -------------------------------------------- */
/*  During Character Generation                 */
/* -------------------------------------------- */

/**
 * A Category 5 injury names the part that was rebuilt. It costs its Empathy and gives no Attribute bonus.
 * @param {string} where  The injury's location ("Chest", "Right Hand / Wrist"...).
 * @param {string} quality  The Quality it was rebuilt with.
 * @returns {string}  What to add to the injury's line (": Reserve Lungs. Empathy 50 to 48"), or "".
 */
export function rebuiltPart(ch, where, quality, ctx) {
  const {d} = ctx, mods = ch.mods ??= [];
  const side = /^(Right|Left)/.exec(where), half = text => side ? side[1] : d(10, `${text}: 1-5 right, 6-10 left`) <= 5 ? "Right" : "Left";
  let name, choice;
  if ( /Skull/.test(where) ) {
    name = d(10, "What was rebuilt: 1-5 an eye, 6-10 the ears") <= 5 ? "Cybernetic Eye" : "Cybernetic Ears";
    if ( name === "Cybernetic Eye" ) {
      const free = SIDES.filter(s => !mods.some(m => m.e === name && m.o === s));
      if ( !free.length ) return "";
      choice = free.length === 1 ? free[0] : half("Which eye");
    }
  } else if ( /Neck/.test(where) ) name = "Voicebox";
  else if ( /Shoulder/.test(where) ) { name = "Cybernetic Arm"; choice = half(""); }
  else if ( /Chest/.test(where) ) name = d(10, "What was rebuilt: 1-5 the heart, 6-10 the lungs") <= 5 ? "Synthetic Heart" : "Reserve Lungs";
  else if ( /Hand/.test(where) ) { name = "Cybernetic Hand"; choice = half(""); }
  else if ( /Pelvis|Thigh/.test(where) ) { name = "Cybernetic Leg"; choice = half("Which leg"); }
  else name = "Hemofilter";
  if ( !entryOf(name, ctx.enh) || mods.some(m => m.e === name && (!choice || m.o === choice)) ) return "";
  const done = addEnhancement(ch, name, {q: quality, c: "Used", o: choice, rb: 1, past: 1, gen: 1}, ctx);
  return `: ${modLabel(done.m)}${done.lines.length ? `. ${done.lines.join(". ")}` : ""}`;
}

/** Which work tends to go with which kind of Enhancement, by career. */
const FIELD = {
  marines: "mil", navy: "mil space", peacekeepers: "mil", recon: "mil", planetary: "mil", intelligence: "mil brain",
  enforcement: "mil", academics: "brain", university: "brain", medical: "med", corporate: "corp", government: "corp",
  entertainment: "show", criminals: "crime", smugglers: "crime space", streets: "crime show", belters: "space work",
  spacers: "space work", colonials: "work", service: "work show", expeditionists: "brain space", incarceration: "crime"
};
/** Careers that issue Enhancements to everyone. */
const SERVE = ["marines", "navy", "peacekeepers", "recon", "intelligence"];

/** The Target Number of the save against Risk Profile, and whether a roll passes (a 01 always, a 100 never). */
const savingTarget = risk => risk + dmOf(risk) + RANDOM_DM;
const saved = (roll, tn) => roll === 1 || (roll !== 100 && roll <= tn);

/** The DM an Attribute score gives. */
function dmOf(v) {
  return v <= 0 ? -10 : v > 120 ? 20 : v >= 101 ? 12 + Math.floor((v - 101) / 5) : v === 100 ? 11 : v >= 96 ? 10 : Math.ceil(v / 5) - 10;
}

/** The career, of those the character has had, whose work issued this Enhancement; undefined if none did. */
const sourceCareer = (entry, ids) => [...ids].reverse().find(id => id !== "university" && (SERVE.includes(id) || (effects(entry).tag || "").split(" ").some(t => t && (FIELD[id] || "").split(" ").includes(t))));

/** The bonus a Kludged part gets: three D10 less 20, so between -17 and +10. */
const kludgedBonus = d => d(10, "", {auto: true}) + d(10, "", {auto: true}) + d(10, "", {auto: true}) - 20;

/** An Enhancement that suits the person's work and purse, and needs nothing else first. Alien grafts are never picked. */
function chooseEnhancement(ch, ids, social, how, ctx) {
  const {d} = ctx, some = list => list[d(list.length, "", {auto: true}) - 1];
  const tags = new Set(ids.flatMap(id => (FIELD[id] || "").split(" ")));
  const purse = social >= 76 ? 1e9 : social >= 56 ? 25000 : social >= 41 ? 14000 : 9500, weights = [];
  for ( const e of ctx.enh ) {
    if ( e.t === "AGGP" || whatIsNeeded(ch, e, ctx.enh) || (e.n === "Regrown Limb" && social < 76) ) continue;
    const own = (effects(e).tag || "").split(" ").some(t => tags.has(t));
    weights.push([e, ({Cmn: 8, Uncmn: 6, Rare: 3, "V. Rare": 1}[e.av] || 1) * (own ? 4 : 1) * (e.price > purse ? 0.1 : 1) * (e.t === "AUG" ? 0.5 : 1)]);
  }
  let point = weights.reduce((sum, w) => sum + w[1], 0) * d(10000, "", {auto: true}) / 10000;
  const entry = (weights.find(w => (point -= w[1]) <= 0) || weights[0])[0];
  const ladder = social <= 25 ? ["Ad-Hoc", "Inferior", "Knock-off", "Knock-off", "Cheap"] : social <= 50 ? ["Knock-off", "Cheap", "Cheap", "Standard", "Standard"]
    : social <= 75 ? ["Cheap", "Standard", "Standard", "Standard", "Reliable (Industrial)"] : ["Standard", "High-End", "High-End", "Elite"];
  const fx = effects(entry), from = how && sourceCareer(entry, ids);
  const quality = from ? issueQuality(from, how(from), d) : some(ladder);
  const skills = fx.skills ? (ch.skills || []).filter(s => !s.own).sort((a, b) => b.v - a.v).slice(0, fx.skills).map(s => s.n) : undefined;
  const result = {n: entry.n, q: quality, c: some(social <= 50 ? ["Used", "Used", "Worn"] : ["Good", "Used", "Used"])};
  if ( isKludged(entry, quality) ) result.k = kludgedBonus(d);
  if ( fx.o ) result.o = some(fx.o);
  if ( skills ) result.p = skills;
  return result;
}

/** Why it was fitted, when it replaced something lost before play began. */
function replacedText(name, choice, list) {
  const lost = effects(entryOf(name, list)).lost;
  if ( !lost ) return "";
  return `It replaces the ${choice && /^(Right|Left)/.test(choice) ? (/Arm|Leg/.test(choice) ? choice : `${choice} ${lost}`).toLowerCase() : lost} lost before play began`;
}

/**
 * At the end of Character Generation: a save against Risk Profile. A success means the character has an Enhancement.
 * @returns {object|null}  The Enhancement fitted, or null.
 */
export function randomEnhancement(ch, ctx) {
  const {d} = ctx, risk = Number(ch.attr["Risk Profile"]) || 0, tn = savingTarget(risk);
  const parts = [["Risk Profile", risk], ["RISK DM", dmOf(risk)], ["Enhancement", RANDOM_DM]].filter((p, i) => !i || p[1]);
  const roll = d(100, "Enhancement: a save against Risk Profile. A success means the character has one", {
    check: {tn, parts}, table: [[1, Math.max(1, Math.min(99, tn)), "Has an Enhancement"], [Math.max(2, tn + 1), 100, "None"]]
  });
  if ( !saved(roll, tn) ) return null;
  const social = Number(ch.attr["Social Background"]) || 0;
  const how = id => {
    const S = ch.careers.filter(c => c.id === id).pop() || {};
    return {rank: S.rank, org: S.sub, native: !!ch.belter, up: social >= 56};
  };
  const chosen = chooseEnhancement(ch, ch.careers.map(c => c.id), social, how, ctx);
  const fitted = addEnhancement(ch, chosen.n, {...chosen, past: 1, gen: 1}, ctx), entry = entryOf(chosen.n, ctx.enh);
  ch.history.push({t: "Enhancement", age: ch.age, lines: [
    `Save against Risk Profile: Target ${tn}, rolled ${roll}: success`,
    `${modLabel(fitted.m)}, ${ENHANCEMENT_TYPES[entry.t]}. ${fitted.m.q}, ${fitted.m.c}`,
    replacedText(chosen.n, fitted.m.o, ctx.enh), ...fitted.lines
  ].filter(Boolean)});
  return fitted.m;
}
