import {ATTRIBUTES, SKILL_MAX, SPEND_MAX_PER_ROLL} from "../config/rules.mjs";
import {difficultyMod, resolveRoll, targetNumber} from "./engine.mjs";
import {promptRollDialog} from "./roll-dialog.mjs";
import {postRollCard} from "./roll-card.mjs";

/**
 * Run a full check for an actor: prompt for options, spend points, roll the D100 (plus any stress dice),
 * resolve it and post the chat card.
 * @param {Actor} actor
 * @param {object} options
 * @param {string} [options.attributeKey]  Attribute check.
 * @param {Item} [options.skill]           Skill check. The skill's linked attribute supplies the DM and is the
 *                                         attribute that can be spent.
 */
export async function performCheck(actor, {attributeKey, skill} = {}) {
  const isSkill = !!skill;
  const key = isSkill ? skill.system.attribute : attributeKey;
  const attr = actor.system.attributes[key];
  const tier = actor.system.stressTier;
  // Attribute check: the attribute's score takes the place of the skill level.
  const base = isSkill ? skill.system.level : attr.active;
  const label = isSkill ? skill.name : game.i18n.localize(`ALIENSUN.Attribute.${key}`);

  const choice = await promptRollDialog({
    actor, label, attributeKey: key, attributeAbbr: ATTRIBUTES[key].abbr, base, dm: attr.dm, pain: actor.pain,
    isSkill, attributeActive: attr.active, spendMax: isSkill ? Math.min(SPEND_MAX_PER_ROLL, attr.active) : 0,
    stressDice: tier.dice, stressBreakMin: tier.breakMin, stressFails: tier.failsOnBreak,
    stressTierLabel: game.i18n.localize(`ALIENSUN.StressTier.${tier.key}`)
  });
  if ( !choice ) return null;

  const spend = isSkill ? choice.spend : 0;
  const target = targetNumber({
    mode: choice.mode, base, dm: attr.dm, difficulty: difficultyMod(choice.difficulty), opposing: choice.opposing,
    modifiers: choice.modifiers, spend, pain: actor.pain
  });

  // The Hail Mary points come off the attribute before the roll and stay depleted whatever the result.
  if ( spend ) await actor.spendAttribute(key, spend);

  // Stress dice are D10s subtracted from the D100: "1d100 - 2d10". The natural result is the D100 alone.
  const roll = new Roll(tier.dice ? `1d100 - ${tier.dice}d10` : "1d100");
  await roll.evaluate();
  const d100 = roll.dice[0].total;
  const stressDice = tier.dice ? roll.dice[1].results.map(r => r.result) : [];
  const result = resolveRoll(target.total, d100, {stressDice, tier});

  // A failed skill check marks the skill for improvement ("Getting Better").
  const marked = isSkill && !result.success && !skill.system.marked && skill.system.level < SKILL_MAX;
  if ( marked ) await skill.update({"system.marked": true});

  await postRollCard({
    actor, roll, result, target, label, attributeKey: key, isSkill, difficulty: choice.difficulty,
    attributeBefore: attr.active, marked
  });
  return {roll, result, target};
}
