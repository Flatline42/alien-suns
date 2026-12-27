import {ATTRIBUTES, SKILL_MAX, SPEND_MAX_PER_ROLL} from "../config/rules.mjs";
import {clampSpend, difficultyMod, resolveRoll, spendableAttributes, targetNumber} from "./engine.mjs";
import {isUsableTool, toolError, toolModifier, toolOutcome, useTool} from "../rules/tools.mjs";
import {rollBreak} from "./stress.mjs";
import {mishapLines} from "./mishap.mjs";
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

  // Gear that can be used on a skill roll.
  const toolInfo = item => ({quantity: item.system.quantity, uses: item.system.uses, quality: item.system.quality, condition: item.system.condition});
  const tools = !isSkill ? [] : actor.items.filter(isUsableTool).map(item => {
    const m = toolModifier(toolInfo(item));
    const uses = item.system.uses.max ? ` (${item.system.uses.value}/${item.system.uses.max})` : "";
    return {id: item.id, label: item.name + uses, ...m};
  });

  const choice = await promptRollDialog({
    actor, label, attributeKey: key, attributeAbbr: ATTRIBUTES[key].abbr, base, dm: attr.dm, pain: actor.pain,
    isSkill, tools, attributeActive: attr.active, spendable, spendMax: isSkill ? SPEND_MAX_PER_ROLL : 0,
    stressDice: tier.dice, stressBreakMin: tier.breakMin, stressFails: tier.failsOnBreak,
    stressTierLabel: game.i18n.localize(`ALIENSUN.StressTier.${tier.key}`)
  });
  if ( !choice ) return null;

  // Points per attribute, clamped to what each attribute has left and to the limit for the roll.
  // A tool adds its Quality and Condition modifiers, and must have Uses left.
  const toolItem = isSkill && choice.tool ? actor.items.get(choice.tool) : null;
  const tool = toolItem ? toolInfo(toolItem) : null;
  if ( tool && toolError(tool) ) {
    ui.notifications.warn(game.i18n.format(`ALIENSUN.Roll.ToolError_${toolError(tool)}`, {tool: toolItem.name}));
    return null;
  }
  const toolMod = tool ? toolModifier(tool) : null;
  choice.modifiers += toolMod?.total ?? 0;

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
  const rolls = [roll];
  const result = resolveRoll(target.total, d100, {stressDice, tier});
  const breakResult = result.break.count ? await rollBreak(actor, result.break.count, rolls) : null;

  // A failed skill check marks the skill for improvement ("Getting Better").
  const marked = isSkill && !result.success && !skill.system.marked && skill.system.level < SKILL_MAX;
  if ( marked ) await skill.update({"system.marked": true});

  // Using the tool spends a Use (or one of the stack). A failed roll also wears it, and may jam it.
  const notes = [];
  let stress = null;
  if ( tool ) {
    const spent = useTool(tool);
    const update = spent.uses !== undefined ? {"system.uses.value": spent.uses} : {"system.quantity": spent.quantity};
    notes.push(game.i18n.format(spent.of ? "ALIENSUN.Roll.ToolUses" : "ALIENSUN.Roll.ToolLeft", {tool: toolItem.name, left: spent.left, max: spent.of}));
    if ( spent.of && spent.spent ) notes.push(game.i18n.format("ALIENSUN.Roll.ToolOutOfUses", {tool: toolItem.name}));
    const outcome = toolOutcome(result, tool.condition);
    if ( outcome.mishap ) {
      stress = outcome.stress;
      if ( outcome.condition !== tool.condition ) {
        update["system.condition"] = outcome.condition;
        notes.push(game.i18n.format("ALIENSUN.Attack.WeaponWorn", {weapon: toolItem.name, condition: game.i18n.localize(`ALIENSUN.Condition.${outcome.condition}`)}));
      }
      notes.push(...await mishapLines(outcome.mishap, "tool", rolls));
    }
    await toolItem.update(update);
  }

  await postRollCard({
    actor, roll: rolls, result, target, label, attributeKey: key, isSkill, difficulty: choice.difficulty, spentList, marked,
    notes, stress, breakResult, toolMod: toolMod ? {name: toolItem.name, quality: toolMod.quality, condition: toolMod.condition} : null
  });
  return {roll, result, target};
}
