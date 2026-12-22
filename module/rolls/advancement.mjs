import {ADVANCEMENT_DIE, SKILL_MAX} from "../config/rules.mjs";

const {renderTemplate} = foundry.applications.handlebars;

/**
 * Roll improvement for every skill marked for advancement. Each marked skill gains ADVANCEMENT_DIE percent,
 * its mark is cleared, and one chat message summarises the lot.
 * @param {Actor} actor
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollAdvancement(actor) {
  const marked = actor.items.filter(i => i.type === "skill" && i.system.marked);
  if ( !marked.length ) return null;

  const rolls = [];
  const rows = [];
  const updates = [];
  for ( const skill of marked ) {
    const roll = new Roll(ADVANCEMENT_DIE);
    await roll.evaluate();
    rolls.push(roll);
    const from = skill.system.level;
    const to = Math.min(SKILL_MAX, from + roll.total);
    rows.push({name: skill.name, from, to, gain: to - from, rolled: roll.total, capped: to < from + roll.total});
    updates.push({_id: skill.id, "system.level": to, "system.marked": false});
  }
  await actor.updateEmbeddedDocuments("Item", updates);

  const content = await renderTemplate("systems/alien-suns/templates/chat/advancement-card.hbs", {
    actorName: actor.name, die: ADVANCEMENT_DIE, max: SKILL_MAX, rows
  });
  return ChatMessage.create(ChatMessage.applyMode({
    speaker: ChatMessage.getSpeaker({actor}), rolls, content, sound: CONFIG.sounds.dice
  }));
}
