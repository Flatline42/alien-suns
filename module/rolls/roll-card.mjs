import {stressTier} from "./engine.mjs";

const {renderTemplate} = foundry.applications.handlebars;
const FLAG = "alien-suns";
const TEMPLATE = "systems/alien-suns/templates/chat/roll-card.hbs";

const signed = n => (n > 0 ? `+${n}` : `${n}`);
const t = key => game.i18n.localize(key);

/** Build the template context for a roll card from stored flag data. */
function cardContext(data, applied = {}) {
  const {result, target} = data;
  const parts = [];
  if ( target.mode === "opposed" ) {
    parts.push({label: t("ALIENSUN.Roll.OpposedBase"), value: target.opposedBase});
    parts.push({label: t(data.isSkill ? "ALIENSUN.Roll.Skill" : "ALIENSUN.Roll.Attribute"), value: target.base});
    parts.push({label: t("ALIENSUN.Roll.Opposing"), value: -target.opposing});
  } else {
    parts.push({label: t(data.isSkill ? "ALIENSUN.Roll.Skill" : "ALIENSUN.Roll.Attribute"), value: target.base, always: true});
    parts.push({label: t("ALIENSUN.Roll.DM"), value: target.dm});
    parts.push({label: t("ALIENSUN.Roll.Difficulty"), value: target.difficulty});
  }
  parts.push({label: t("ALIENSUN.Roll.Mods"), value: target.modifiers});
  parts.push({label: t("ALIENSUN.Roll.Spent"), value: target.spend});
  parts.push({label: t("ALIENSUN.Roll.Pain"), value: -target.pain});

  const brk = result.break;
  let breakText = "";
  if ( brk.automatic ) breakText = t("ALIENSUN.Break.Automatic");
  else if ( brk.byStress ) breakText = game.i18n.format("ALIENSUN.Break.ByStress", {value: Math.max(...brk.dice)});
  if ( brk.forcesFailure ) breakText += ` ${t("ALIENSUN.Break.Fails")}`;

  return {
    ...data,
    resultLabel: t(`ALIENSUN.Result.${result.key}`),
    success: result.success,
    critical: !!result.critical,
    margin: signed(result.margin),
    modeLabel: target.mode === "opposed" ? t("ALIENSUN.Roll.ModeOpposed") : data.difficultyLabel,
    targetParts: parts.filter(p => p.always || p.value !== 0),
    d100: result.d100,
    finalRoll: result.roll,
    hasStressDice: result.stressDice.length > 0,
    stressDiceText: result.stressDice.join(" + "),
    stressSum: result.stressSum,
    break: brk.triggered ? {text: breakText.trim(), automatic: brk.automatic} : null,
    spent: data.spent ? {abbr: data.attributeAbbr, points: data.spent, before: data.attributeBefore, after: data.attributeBefore - data.spent} : null,
    stress: result.stress ? {
      delta: result.stress,
      label: signed(result.stress),
      gain: result.stress > 0,
      applied: !!applied.stress
    } : null
  };
}

/** Post the roll result as a chat message with apply buttons. */
export async function postRollCard({actor, roll, result, target, label, attributeKey, isSkill, difficulty, attributeBefore, marked = false}) {
  const data = {
    actorUuid: actor.uuid, actorName: actor.name, label, attributeKey, isSkill, difficulty, marked,
    attributeLabel: t(`ALIENSUN.AttributeAbbr.${attributeKey}`),
    attributeAbbr: t(`ALIENSUN.AttributeAbbr.${attributeKey}`),
    attributeBefore,
    difficultyLabel: t(`ALIENSUN.Difficulty.${difficulty}`),
    spent: target.spend,
    result, target
  };
  const content = await renderTemplate(TEMPLATE, cardContext(data));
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
  const data = message.getFlag(FLAG, "card");
  const applied = message.getFlag(FLAG, "applied") ?? {};
  const content = await renderTemplate(TEMPLATE, cardContext(data, applied));
  return message.update({content});
}

/** Handle the "apply stress" button. */
async function onApplyStress(message, button) {
  const data = message.getFlag(FLAG, "card");
  const applied = message.getFlag(FLAG, "applied") ?? {};
  if ( applied.stress ) return;
  const actor = await fromUuid(data.actorUuid);
  if ( !actor?.isOwner ) return ui.notifications.warn(t("ALIENSUN.Roll.NotOwner"));
  button.disabled = true;
  const delta = data.result.stress;
  const value = await actor.applyStress(delta);
  ui.notifications.info(game.i18n.format("ALIENSUN.Roll.StressApplied", {
    name: actor.name, delta: signed(delta), value, tier: stressTier(value).key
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
