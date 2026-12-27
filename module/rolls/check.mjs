import {ATTRIBUTES, SKILL_MAX, SPEND_MAX_PER_ROLL} from "../config/rules.mjs";
import {clampSpend, difficultyMod, resolveRoll, spendableAttributes, targetNumber} from "./engine.mjs";
import {promptRollDialog} from "./roll-dialog.mjs";
import {postRollCard} from "./roll-card.mjs";

/**
 * Run a full check for an actor: prompt for options, spend points, roll the D100 (plus any stress dice),
 * resolve it and post the chat card.
 * @param {Actor} actor
 * @param {object} options
 * @param {string} [options.attributeKey]  Attribute check.
 * @param {Item} [options.skill]           Skill check. The skill's linked attribute supplies the DM. Points can be
 *                                         spent from that attribute, Intuition, and (Social skills) Conviction.
 */
/**
 * Roll the D100 with the stress dice taken off it ("1d100 - 2d10"). The natural result is the D100 alone.
 * @param {{dice: number}} tier  The actor's stress tier.
 */
export async function rollD100(tier) {
  const roll = new Roll(tier.dice ? `1d100 - ${tier.dice}d10` : "1d100");
  await roll.evaluate();
  return {
    roll, d100: roll.dice[0].total,
    stressDice: tier.dice ? roll.dice[1].results.map(r => r.result) : []
  };
}

export async function performCheck(actor, {attributeKey, skill} = {}) {
  const isSkill = !!skill;
  const key = isSkill ? skill.system.attribute : attributeKey;
  const attr = actor.system.attributes[key];
  const tier = actor.system.stressTier;
  // Attribute check: the attribute's score takes the place of the skill level.
  const base = isSkill ? skill.system.level : attr.active;
  const label = isSkill ? skill.name : game.i18n.localize(`ALIENSUN.Attribute.${key}`);

  // Attributes the player may spend points from on this roll (skill rolls only).
  const spendable = !isSkill ? [] : spendableAttributes(key, skill.system.social).map(k => {
    const a = actor.system.attributes[k];
    return {key: k, abbr: ATTRIBUTES[k].abbr, name: game.i18n.localize(`ALIENSUN.Attribute.${k}`), active: a.active, dm: a.dm};
  });

  const choice = await promptRollDialog({
    actor, label, attributeKey: key, attributeAbbr: ATTRIBUTES[key].abbr, base, dm: attr.dm, pain: actor.pain,
    isSkill, attributeActive: attr.active, spendable, spendMax: isSkill ? SPEND_MAX_PER_ROLL : 0,
    stressDice: tier.dice, stressBreakMin: tier.breakMin, stressFails: tier.failsOnBreak,
    stressTierLabel: game.i18n.localize(`ALIENSUN.StressTier.${tier.key}`)
  });
  if ( !choice ) return null;

  // Points per attribute, clamped to what each attribute has left and to the limit for the roll.
  const spentPoints = clampSpend(choice.spend, Object.fromEntries(spendable.map(s => [s.key, s.active])));
  const spend = Object.values(spentPoints).reduce((a, b) => a + b, 0);
  const target = targetNumber({
    mode: choice.mode, base, dm: attr.dm, difficulty: difficultyMod(choice.difficulty), opposing: choice.opposing,
    modifiers: choice.modifiers, spend, pain: actor.pain
  });

  // The points come off the attributes before the roll and stay depleted whatever the result.
  const spentList = spendable.filter(s => spentPoints[s.key]).map(s => ({abbr: s.abbr, points: spentPoints[s.key], before: s.active}));
  if ( spend ) await actor.spendAttributes(spentPoints);

  // Stress dice are D10s subtracted from the D100: "1d100 - 2d10". The natural result is the D100 alone.
  const {roll, d100, stressDice} = await rollD100(tier);
  const result = resolveRoll(target.total, d100, {stressDice, tier});

  // A failed skill check marks the skill for improvement ("Getting Better").
  const marked = isSkill && !result.success && !skill.system.marked && skill.system.level < SKILL_MAX;
  if ( marked ) await skill.update({"system.marked": true});

  await postRollCard({
    actor, roll, result, target, label, attributeKey: key, isSkill, difficulty: choice.difficulty, spentList, marked
  });
  return {roll, result, target};
}
