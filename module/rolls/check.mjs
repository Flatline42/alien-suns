import {ATTRIBUTES, SKILL_MAX} from "../config/rules.mjs";
import {difficultyMod, resolveRoll, targetNumber} from "./engine.mjs";
import {promptRollDialog} from "./roll-dialog.mjs";
import {postRollCard} from "./roll-card.mjs";

/**
 * Run a full check for an actor: prompt for options, spend points, roll 1d100, post the chat card.
 * @param {Actor} actor
 * @param {object} options
 * @param {string} [options.attributeKey]  Attribute check.
 * @param {Item} [options.skill]           Skill check (the linked attribute supplies the DM).
 */
export async function performCheck(actor, {attributeKey, skill} = {}) {
  const isSkill = !!skill;
  const key = isSkill ? skill.system.attribute : attributeKey;
  const attr = actor.system.attributes[key];
  const dm = attr.dm;
  // Attribute check: the attribute itself is the base. Skill check: the skill level is the base.
  const base = isSkill ? skill.system.level : attr.active;
  const label = isSkill ? skill.name : game.i18n.localize(`ALIENSUN.Attribute.${key}`);

  // Intuition may be spent on skill rolls. Conviction only on Social or combat skills.
  const spendable = {};
  if ( isSkill ) {
    spendable.intu = actor.system.attributes.intu.active;
    if ( skill.system.category === "social" || skill.system.combat ) spendable.conv = actor.system.attributes.conv.active;
  }

  const choice = await promptRollDialog({
    actor, label, attributeKey: key, base, dm, pain: actor.pain, spendable, isSkill,
    skillLevel: isSkill ? skill.system.level : null, attributeValue: attr.active
  });
  if ( !choice ) return null;

  const spend = Object.values(choice.spend).reduce((a, b) => a + b, 0);
  const target = targetNumber({
    base, dm, difficulty: difficultyMod(choice.difficulty), modifiers: choice.modifiers, spend, pain: actor.pain
  });

  // Spent points are depleted before the roll and stay depleted, whatever the result.
  for ( const [k, points] of Object.entries(choice.spend) ) await actor.spendAttribute(k, points);

  const roll = new Roll("1d100");
  await roll.evaluate();
  const result = resolveRoll(target.total, roll.total);

  // A failed skill check marks the skill for improvement. Placeholder rule, pending the rules author.
  const marked = isSkill && !result.success && !skill.system.marked && skill.system.level < SKILL_MAX;
  if ( marked ) await skill.update({"system.marked": true});

  await postRollCard({
    actor, roll, result, target, label, attributeKey: key, isSkill, difficulty: choice.difficulty, spendDetail: choice.spend, marked
  });
  return {roll, result, target};
}

export {ATTRIBUTES};
