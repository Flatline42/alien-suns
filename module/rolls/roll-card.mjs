import {stressTier} from "./engine.mjs";

const {renderTemplate} = foundry.applications.handlebars;
const FLAG = "alien-suns";

/** Build the template context for a roll card from stored flag data. */
function cardContext(data, applied = {}) {
  const {result, target, roll} = data;
  const stressApplied = !!applied.stress;
  return {
    ...data,
    resultLabel: game.i18n.localize(`ALIENSUN.Result.${result.key}`),
    success: result.success,
    critical: !!result.critical,
    fumble: result.fumble,
    fumbleLabel: result.fumble ? game.i18n.localize(`ALIENSUN.Fumble.${result.fumble}`) : "",
    margin: `${result.margin > 0 ? "+" : ""}${result.margin}`,
    roll,
    target,
    targetParts: [
      {label: game.i18n.localize(data.isSkill ? "ALIENSUN.Roll.Skill" : "ALIENSUN.Roll.Attribute"), value: target.base},
      {label: game.i18n.localize("ALIENSUN.Roll.DM"), value: target.dm},
      {label: game.i18n.localize("ALIENSUN.Roll.Difficulty"), value: target.difficulty},
      {label: game.i18n.localize("ALIENSUN.Roll.Mods"), value: target.modifiers},
      {label: game.i18n.localize("ALIENSUN.Roll.Spent"), value: target.spend},
      {label: game.i18n.localize("ALIENSUN.Roll.Pain"), value: -target.pain}
    ].filter(p => p.value !== 0 || p.label === game.i18n.localize(data.isSkill ? "ALIENSUN.Roll.Skill" : "ALIENSUN.Roll.Attribute")),
    stress: result.stress ? {
      delta: result.stress,
      label: `${result.stress > 0 ? "+" : ""}${result.stress}`,
      gain: result.stress > 0,
      applied: stressApplied
    } : null
  };
}

/**
 * Post the roll result as a chat message with apply buttons.
 */
export async function postRollCard({actor, roll, result, target, label, attributeKey, isSkill, difficulty, spendDetail, marked = false}) {
  const data = {
    actorUuid: actor.uuid, actorName: actor.name, label, attributeKey, isSkill, difficulty, spendDetail,
    attributeLabel: game.i18n.localize(`ALIENSUN.AttributeAbbr.${attributeKey}`),
    difficultyLabel: game.i18n.localize(`ALIENSUN.Difficulty.${difficulty}`),
    result, target, roll: roll.total, marked
  };
  const content = await renderTemplate("systems/alien-suns/templates/chat/roll-card.hbs", cardContext(data));
  const chatData = ChatMessage.applyMode({
    speaker: ChatMessage.getSpeaker({actor}),
    rolls: [roll],
    content,
    sound: CONFIG.sounds.dice,
    flags: {[FLAG]: {card: data, applied: {}}}
  });
  return ChatMessage.create(chatData);
}

/** Re-render a card's content after a button has been used. */
async function refreshCard(message) {
  const flags = message.getFlag(FLAG, "card");
  const applied = message.getFlag(FLAG, "applied") ?? {};
  const content = await renderTemplate("systems/alien-suns/templates/chat/roll-card.hbs", cardContext(flags, applied));
  return message.update({content});
}

/** Handle the "apply stress" button. */
async function onApplyStress(message, button) {
  const data = message.getFlag(FLAG, "card");
  const applied = message.getFlag(FLAG, "applied") ?? {};
  if ( applied.stress ) return;
  const actor = await fromUuid(data.actorUuid);
  if ( !actor?.isOwner ) {
    return ui.notifications.warn(game.i18n.localize("ALIENSUN.Roll.NotOwner"));
  }
  button.disabled = true;
  const value = await actor.applyStress(data.result.stress);
  const delta = data.result.stress;
  ui.notifications.info(game.i18n.format("ALIENSUN.Roll.StressApplied", {
    name: actor.name, delta: `${delta > 0 ? "+" : ""}${delta}`, value, tier: stressTier(value).key
  }));
  // The author or a GM can update the message. If neither, the actor update above still stands.
  if ( message.canUserModify(game.user, "update") ) {
    await message.update({[`flags.${FLAG}.applied.stress`]: true});
    await refreshCard(message);
  }
}

/** Wire up chat card buttons. Called from the renderChatMessageHTML hook. */
export function activateCardListeners(message, html) {
  if ( !message.getFlag(FLAG, "card") ) return;
  html.querySelectorAll("[data-action='applyStress']").forEach(button => {
    button.addEventListener("click", event => {
      event.preventDefault();
      onApplyStress(message, button);
    });
  });
}
