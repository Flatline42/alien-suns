/**
 * The skill list (data/skills.json, imported from the web companion app) and helpers to turn entries into skill items.
 */
import {
  ATTRIBUTE_KEYS, DEFAULT_CONDITION, DEFAULT_QUALITY, LOCATIONS, SKILL_ATTRIBUTE_FIXES, STARTER_CLOTHES,
  STARTER_SKILL_LEVEL, STARTER_SKILLS, STORED_ATTRIBUTES
} from "../config/rules.mjs";
import {parseUses} from "../rules/gear.mjs";

const SKILLS_PATH = "systems/alien-suns/data/skills.json";
let skills = null;

/** Load the skill list once. */
export async function loadSkills() {
  skills ??= await foundry.utils.fetchJsonWithTimeout(SKILLS_PATH);
  return skills;
}

const reference = {};

/** One of the reference lists in data/reference/ (breaks, catas, conditions, addictions, stressors...), loaded once. */
export async function loadReference(name) {
  reference[name] ??= await foundry.utils.fetchJsonWithTimeout(`systems/alien-suns/data/reference/${name}.json`);
  return reference[name];
}

const CAREER_IDS = ["academics", "belters", "colonials", "corporate", "criminals", "enforcement", "entertainment", "expeditionists", "government", "incarceration",
  "intelligence", "marines", "medical", "navy", "peacekeepers", "planetary", "recon", "service", "smugglers", "spacers", "streets", "university"];
let careers = null;

/** Every career (data/careers/<id>.json), by id, loaded once. */
export async function loadCareers() {
  careers ??= Object.fromEntries(await Promise.all(CAREER_IDS.map(async id => [id, await foundry.utils.fetchJsonWithTimeout(`systems/alien-suns/data/careers/${id}.json`)])));
  return careers;
}

/** Other names pages use for skills (data/skill-aliases.json). */
export const loadSkillAliases = () => foundry.utils.fetchJsonWithTimeout("systems/alien-suns/data/skill-aliases.json");

/** The name lists, by background (data/names.json). */
export const loadNames = () => foundry.utils.fetchJsonWithTimeout("systems/alien-suns/data/names.json");

/** The tables the Break rules roll on. */
export async function loadStressTables() {
  const [breaks, catas, conditions, addictions] = await Promise.all(["breaks", "catas", "conditions", "addictions"].map(loadReference));
  return {breaks, catas, conditions, addictions};
}

/** Attribute keys a skill list entry offers. A `*` means any attribute of choice. */
export function entryAttributes(entry) {
  if ( entry.a.includes("*") ) return [...STORED_ATTRIBUTES];
  const keys = entry.a.map(name => ATTRIBUTE_KEYS[name]).filter(Boolean);
  const fix = SKILL_ATTRIBUTE_FIXES[entry.n];
  if ( fix && !keys.includes(fix) ) keys.unshift(fix);
  return keys;
}

/**
 * The attribute to roll a skill with: the fixed one if the sheet has one for it, otherwise whichever choice the
 * actor is best at.
 * @param {object} entry   Skill list entry.
 * @param {Actor} [actor]
 */
export function bestAttribute(entry, actor) {
  const keys = entryAttributes(entry);
  const fixed = SKILL_ATTRIBUTE_FIXES[entry.n];
  if ( fixed ) return fixed;
  if ( !actor ) return keys[0];
  return keys.reduce((best, key) => (actor.system.attributes[key]?.active ?? 0) > (actor.system.attributes[best]?.active ?? 0) ? key : best, keys[0]);
}

/** Item data for a skill list entry. */
export function skillItemData(entry, actor, level = 0) {
  return {
    name: entry.n, type: "skill", img: "icons/svg/d20-grey.svg",
    system: {
      category: entry.c, attributes: entryAttributes(entry), attribute: bestAttribute(entry, actor), level,
      description: entry.d ? `<p>${foundry.utils.escapeHTML(entry.d)}</p>` : "",
      rules: entry.x ? entry.x.split("\n").map(line => `<p>${foundry.utils.escapeHTML(line)}</p>`).join("") : ""
    }
  };
}

/**
 * Item data for a talent from the talent list (data/reference/talents.json).
 * @param {object} entry     The list entry: `{n, a, x, ms, p, px}` (name, attributes, text, milestones, Industry Perk and its text).
 * @param {object} [o]       `{key, attribute, level, career, marked, perk, lifelong}`; `attribute` is a key such as "emp".
 */
export function talentItemData(entry, {key = "", attribute, level = 25, career = "", marked = false, perk = true, lifelong = false} = {}) {
  const choices = (entry.a ?? []).map(name => ATTRIBUTE_KEYS[name]).filter(Boolean);
  const escape = text => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const paragraphs = text => (text ?? "").split("\n").filter(Boolean).map(line => `<p>${escape(line)}</p>`).join("");
  return {
    name: entry.n, type: "talent", img: "icons/svg/aura.svg",
    system: {
      level, marked, attribute: attribute ?? choices[0] ?? "emp", career, key, perk, perkName: entry.p ?? "", lifelong,
      description: paragraphs(entry.x), perkText: paragraphs(entry.px),
      milestones: (entry.ms ?? []).map(([at, text]) => ({at: Number(at) || 0, text: String(text ?? "")}))
    }
  };
}

/** Item data for the skills every new character has. */
export async function starterSkillData(actor) {
  const list = await loadSkills();
  return STARTER_SKILLS.map(name => list.find(s => s.n === name)).filter(Boolean)
    .map(entry => skillItemData(entry, actor, STARTER_SKILL_LEVEL));
}

/* -------------------------------------------- */
/*  Gear                                        */
/* -------------------------------------------- */

const GEAR_PATH = name => `systems/alien-suns/data/reference/${name}.json`;
let gear = null;

/** The weapon, armor and item lists, loaded once: `{weapons, armor, items}`. */
export async function loadGear() {
  gear ??= {
    weapons: await foundry.utils.fetchJsonWithTimeout(GEAR_PATH("weapons")),
    armor: await foundry.utils.fetchJsonWithTimeout(GEAR_PATH("armor")),
    items: await foundry.utils.fetchJsonWithTimeout(GEAR_PATH("items"))
  };
  return gear;
}

const paragraph = text => text ? `<p>${foundry.utils.escapeHTML(text)}</p>` : "";

/** The starting Uses for an item: a count, or dice rolled for it. The lists also have items with no Uses. */
async function startingUses(text) {
  const uses = parseUses(text);
  if ( !uses ) return 0;
  if ( uses.fixed ) return uses.fixed;
  return Math.max(1, (await new Roll(uses.dice).evaluate()).total);
}

/** Which armor locations the list's `ar` array (head, chest, abdomen, right arm, left arm, right leg, left leg) means. */
const perLocation = list => Object.fromEntries(LOCATIONS.map((key, i) => [key, Number(list?.[i]) || 0]));

/**
 * Item data for an Enhancement from the list (data/reference/enh.json).
 * @param {object} entry  An entry of enh.json.
 * @param {object} [options]  `quality`, `condition`, `choice` (a side or kind), `empathy` (what it cost).
 */
export function enhancementItemData(entry, {quality = DEFAULT_QUALITY, condition = "new", choice = "", empathy = 0} = {}) {
  return {
    name: entry.n, type: "enhancement", img: "icons/svg/upgrade.svg", system: {
      enhancement: entry.n, kind: entry.t, group: entry.g, quality, condition, choice, empathy,
      description: paragraph(entry.d), rules: paragraph(entry.m)
    }
  };
}

/**
 * Item data for a catalogue entry.
 * @param {"weapon"|"armor"|"gear"} type
 * @param {object} entry  An entry of weapons.json, armor.json or items.json.
 * @param {object} [options]  `quality`, `condition`, `quantity`.
 */
export async function gearItemData(type, entry, {quality = DEFAULT_QUALITY, condition = DEFAULT_CONDITION, quantity = 1} = {}) {
  const system = {
    quantity, quality, condition, mass: entry.mass ?? 0, price: entry.price ?? 0, list: entry.list ?? 0, category: entry.cat ?? "",
    size: entry.size ?? "",
    availability: entry.avail ?? "", description: paragraph(entry.d), rules: paragraph(entry.mech)
  };
  const uses = await startingUses(entry.uses);
  if ( uses ) system.uses = {value: uses, max: uses};
  if ( entry.own ) system.stored = true;

  if ( type === "weapon" ) {
    Object.assign(system, {
      kind: entry.k, class: String(entry.cl ?? "0"), damage: entry.dmg ?? 0, skills: entry.k === "gun" ? [] : [...(entry.skill ?? [])]
    });
    if ( entry.k === "gun" ) {
      Object.assign(system, {
        magazine: {value: entry.mag, max: entry.mag}, ammunition: [...entry.ammo], loaded: entry.ammo[0],
        ranges: [...entry.rng], rateOfFire: entry.rof ?? 0, recoil: entry.rec ?? "",
        automatic: /PDW|ACR|Service Rifle|Squad Automatic/.test(entry.n)
      });
      if ( /HWFT/.test(entry.d ?? "") || /RPG|Anti-M/.test(entry.n) ) system.skills = ["HWFT: Heavy Weapons Firearms Training"];
    } else Object.assign(system, {damageType: entry.type ?? "", thrown: !!entry.thr});
  } else if ( type === "armor" ) {
    Object.assign(system, {
      class: String(entry.cl ?? "0"), rating: perLocation(entry.ar), damage: perLocation([]), bulk: entry.bulk ?? 0,
      thermal: entry.th ?? 0, corrosive: entry.co ?? 0, radiological: entry.ra ?? 0, worn: false, stored: false,
      power: {value: entry.pow ?? 0, max: entry.pow ?? 0}, air: {value: entry.air ?? 0, max: entry.air ?? 0}
    });
  }
  return {name: entry.n, type, img: GEAR_IMAGES[type], system};
}

const GEAR_IMAGES = {weapon: "icons/svg/sword.svg", armor: "icons/svg/shield.svg", gear: "icons/svg/item-bag.svg"};

/** Clothes every new character wears: a shirt and jeans, Used, put on. */
export async function starterGearData() {
  const list = await loadGear();
  const made = [];
  for ( const name of STARTER_CLOTHES ) {
    const entry = list.armor.find(a => a.n === name);
    if ( !entry ) continue;
    const data = await gearItemData("armor", entry, {condition: "used"});
    data.system.worn = true;
    made.push(data);
  }
  return made;
}
