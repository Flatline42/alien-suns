/**
 * The skill list (data/skills.json, imported from the web companion app) and helpers to turn entries into skill items.
 */
import {
  ATTRIBUTE_KEYS, SKILL_ATTRIBUTE_FIXES, STARTER_SKILL_LEVEL, STARTER_SKILLS, STORED_ATTRIBUTES
} from "../config/rules.mjs";

const SKILLS_PATH = "systems/alien-suns/data/skills.json";
let skills = null;

/** Load the skill list once. */
export async function loadSkills() {
  skills ??= await foundry.utils.fetchJsonWithTimeout(SKILLS_PATH);
  return skills;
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

/** Item data for the skills every new character has. */
export async function starterSkillData(actor) {
  const list = await loadSkills();
  return STARTER_SKILLS.map(name => list.find(s => s.n === name)).filter(Boolean)
    .map(entry => skillItemData(entry, actor, STARTER_SKILL_LEVEL));
}
