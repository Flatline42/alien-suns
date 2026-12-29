import {ADVANCEMENT_DIE, ATTRIBUTES, RECOVERY_DIE, STORED_ATTRIBUTES} from "../config/rules.mjs";
import {resolveRecovery, skillImprovement} from "./engine.mjs";

const {renderTemplate} = foundry.applications.handlebars;
const TEMPLATE = "systems/alien-suns/templates/chat/advancement-card.hbs";

/** Build a die formula with a signed modifier, e.g. "1d4 + 2" or "1d4 - 3". */
const withModifier = (die, mod) => mod ? `${die} ${mod > 0 ? "+" : "-"} ${Math.abs(mod)}` : die;

async function postCard(actor, rolls, data) {
  const content = await renderTemplate(TEMPLATE, {actorName: actor.name, ...data});
  return ChatMessage.create(ChatMessage.applyMode({
    speaker: ChatMessage.getSpeaker({actor}), rolls, content, sound: CONFIG.sounds.dice
  }));
}

/**
 * "Getting Better": roll improvement for every skill marked for advancement. Each marked skill gains
 * the die plus the character's INT DM (never below zero), to a maximum of 100. Marks are then cleared.
 * @param {Actor} actor
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollAdvancement(actor) {
  const marked = actor.items.filter(i => ["skill", "talent"].includes(i.type) && i.system.marked);
  if ( !marked.length ) return null;
  const intDM = actor.system.attributes.int.dm;

  const rolls = [];
  const rows = [];
  const updates = [];
  for ( const skill of marked ) {
    const roll = new Roll(ADVANCEMENT_DIE);
    await roll.evaluate();
    rolls.push(roll);
    const r = skillImprovement({level: skill.system.level, roll: roll.total, intDM});
    rows.push({
      name: skill.name, from: `${r.from}%`, to: `${r.to}%`, gain: r.gain, capped: r.capped,
      detail: game.i18n.format("ALIENSUN.Advance.RollDetail", {die: roll.total, dm: intDM >= 0 ? `+${intDM}` : intDM})
    });
    updates.push({_id: skill.id, "system.level": r.to, "system.marked": false});
  }
  await actor.updateEmbeddedDocuments("Item", updates);

  return postCard(actor, rolls, {
    title: game.i18n.localize("ALIENSUN.Advance.Title"),
    subtitle: game.i18n.format("ALIENSUN.Advance.Rule", {die: ADVANCEMENT_DIE, dm: intDM >= 0 ? `+${intDM}` : intDM}),
    rows
  });
}

/**
 * Recovery for attributes: roll the recovery die for every depleted attribute onto its running sum. Once the sum
 * is greater than the depleted amount, the attribute is restored and the whole sum is added to it.
 * @param {Actor} actor
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollRecovery(actor) {
  const depleted = STORED_ATTRIBUTES.filter(k => actor.system.attributes[k].spent > 0);
  if ( !depleted.length ) return null;

  const rolls = [];
  const rows = [];
  const update = {};
  for ( const key of depleted ) {
    const attr = actor.system.attributes[key];
    const roll = new Roll(RECOVERY_DIE);
    await roll.evaluate();
    rolls.push(roll);
    const r = resolveRecovery({value: attr.value, spent: attr.spent, regained: attr.regained, roll: roll.total});
    update[`system.attributes.${key}.value`] = r.value;
    update[`system.attributes.${key}.spent`] = r.spent;
    update[`system.attributes.${key}.regained`] = r.regained;
    const abbr = ATTRIBUTES[key].abbr;
    rows.push({
      name: `${abbr} (${game.i18n.localize(`ALIENSUN.Attribute.${key}`)})`,
      from: game.i18n.format("ALIENSUN.Advance.Depleted", {n: attr.spent}),
      to: r.restored ? game.i18n.localize("ALIENSUN.Advance.Restored")
        : game.i18n.format("ALIENSUN.Advance.RecoverySoFar", {sum: r.sum, spent: r.spent}),
      gain: r.gained, gainLabel: r.gained ? `+${r.gained}` : "",
      detail: game.i18n.format("ALIENSUN.Advance.RecoveryRoll", {die: roll.total, sum: r.sum})
    });
  }
  await actor.update(update);

  return postCard(actor, rolls, {
    title: game.i18n.localize("ALIENSUN.Advance.RecoveryTitle"),
    subtitle: game.i18n.format("ALIENSUN.Advance.RecoveryRule", {die: RECOVERY_DIE}),
    rows
  });
}
