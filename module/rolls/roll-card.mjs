import {stressTier} from "./engine.mjs";
import {applyBreak, breakLines, rollBreakingPoint} from "./stress.mjs";

const {renderTemplate} = foundry.applications.handlebars;
const FLAG = "alien-suns";
const TEMPLATE = "systems/alien-suns/templates/chat/roll-card.hbs";

const signed = n => (n > 0 ? `+${n}` : `${n}`);
const t = key => game.i18n.localize(key);

/** The stress a roll brings. An attack has its own figure for each result. */
const stressDelta = data => data.attack?.stress ?? data.stressOverride ?? data.result.stress;

/** The attack part of a card: what was hit, what it did, and what happened to the weapon. */
/** What armor of a higher Class than the weapon does: stops the blow, though a Critical Hit still wears it. */
function lowClassLine(d) {
  const roman = ["0", "I", "II", "III", "IV", "V", "VI", "VII"];
  const worn = d.armorLoss
    ? game.i18n.format("ALIENSUN.Attack.CriticalLowersAR", {n: d.armorLoss})
    : game.i18n.localize("ALIENSUN.Attack.NoArmorDamage");
  const through = d.through
    ? game.i18n.format("ALIENSUN.Attack.BluntThrough", {n: d.through})
    : game.i18n.localize("ALIENSUN.Attack.NothingThrough");
  return game.i18n.format("ALIENSUN.Attack.LowClass", {weapon: roman[d.weaponClass] ?? d.weaponClass, armor: d.targetClass, worn, through});
}

function attackContext(attack, applied) {
  const d = attack.damage;
  return {
    ...attack,
    outcomeLabel: attack.outcome,
    parts: attack.parts.map(p => ({...p, signed: signed(p.value)})),
    hit: !!d,
    damage: d ? {
      ...d,
      typeLabel: d.type,
      automatic: attack.mode === "burst" || attack.mode === "auto",
      multiplier: d.multiplier,
      hasArmor: d.armored,
      lowClass: d.lowClass ? lowClassLine(d) : null
    } : null,
    applied: !!applied.damage,
    canApply: !!attack.apply
  };
}

/** Build the template context for a roll card from stored flag data. */
function cardContext(data, applied = {}) {
  const {result, target} = data;
  const parts = [];
  if ( target.mode === "opposed" ) {
    parts.push({label: t("ALIENSUN.Roll.OpposedBase"), value: target.opposedBase});
    parts.push({label: t(data.isSkill ? "ALIENSUN.Roll.Skill" : "ALIENSUN.Roll.Attribute"), value: target.base});
    parts.push({label: t("ALIENSUN.Roll.DM"), value: target.dm});
    parts.push({label: t("ALIENSUN.Roll.Opposing"), value: -target.opposing});
    parts.push({label: t("ALIENSUN.Roll.Difficulty"), value: target.difficulty});
  } else {
    parts.push({label: t(data.isSkill ? "ALIENSUN.Roll.Skill" : "ALIENSUN.Roll.Attribute"), value: target.base, always: true});
    parts.push({label: t("ALIENSUN.Roll.DM"), value: target.dm});
    parts.push({label: t("ALIENSUN.Roll.Difficulty"), value: target.difficulty});
  }
  // The tool's modifiers are inside the typed ones; show them on their own lines.
  const tool = data.toolMod;
  if ( tool ) {
    parts.push({label: game.i18n.format("ALIENSUN.Roll.ToolPart", {tool: tool.name}), value: tool.quality});
    parts.push({label: game.i18n.format("ALIENSUN.Roll.ToolPartCondition", {tool: tool.name}), value: tool.condition});
  }
  parts.push({label: t("ALIENSUN.Roll.Mods"), value: target.modifiers - (tool ? tool.quality + tool.condition : 0)});
  parts.push({label: t("ALIENSUN.Roll.Spent"), value: target.spend});
  parts.push({label: t("ALIENSUN.Roll.Pain"), value: -target.pain});

  const brk = result.break;
  let breakText = "";
  if ( brk.automatic ) breakText = t("ALIENSUN.Break.Automatic");
  else if ( brk.byStress ) breakText = game.i18n.format("ALIENSUN.Break.ByStress", {value: Math.max(...brk.dice)});
  if ( brk.count > 1 ) breakText += ` ${game.i18n.format("ALIENSUN.Break.Count", {count: brk.count})}`;
  if ( brk.forcesFailure ) breakText += ` ${t("ALIENSUN.Break.Fails")}`;
  return {
    ...data,
    resultLabel: t(`ALIENSUN.Result.${result.key}`),
    wouldBe: result.wouldBe ? game.i18n.format("ALIENSUN.Break.WouldBe", {result: t(`ALIENSUN.Result.${result.wouldBe}`)}) : "",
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
    break: brk.triggered ? {
      text: breakText.trim(), automatic: brk.automatic,
      lines: data.breakResult ? breakLines(data.breakResult.events) : [],
      applied: !!applied.break, canApply: !!data.breakResult
    } : null,
    spentList: (data.spentList ?? []).map(s => ({abbr: s.abbr, points: s.points, before: s.before, after: s.before - s.points})),
    stress: stressDelta(data) ? {
      delta: stressDelta(data),
      label: signed(stressDelta(data)),
      gain: stressDelta(data) > 0,
      applied: !!applied.stress
    } : null,
    attack: data.attack ? attackContext(data.attack, applied) : null
  };
}

/** Post the roll result as a chat message with apply buttons. */
export async function postRollCard({actor, roll, result, target, label, attributeKey, isSkill, difficulty, spentList = [], marked = false, attack = null, notes = [], stress = null, toolMod = null, breakResult = null}) {
  const data = {
    actorUuid: actor.uuid, actorName: actor.name, label, attributeKey, isSkill, difficulty, marked,
    attributeLabel: t(`ALIENSUN.AttributeAbbr.${attributeKey}`),
    attributeAbbr: t(`ALIENSUN.AttributeAbbr.${attributeKey}`),
    spentList,
    difficultyLabel: t(`ALIENSUN.Difficulty.${difficulty}`),
    result, target, attack, notes, stressOverride: stress, toolMod, breakResult
  };
  const content = await renderTemplate(TEMPLATE, cardContext(data));
  const chatData = ChatMessage.applyMode({
    speaker: ChatMessage.getSpeaker({actor}),
    rolls: [roll].flat(),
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
  const delta = stressDelta(data);
  const {value, breakingPoint} = await actor.applyStress(delta);
  ui.notifications.info(game.i18n.format("ALIENSUN.Roll.StressApplied", {
    name: actor.name, delta: signed(delta), value, tier: t(`ALIENSUN.StressTier.${stressTier(value).key}`)
  }));
  if ( breakingPoint ) {
    ui.notifications.warn(game.i18n.format("ALIENSUN.Roll.StressBreakingPoint", {name: actor.name}));
    await rollBreakingPoint(actor);
  }
  // The author or a GM can update the message. If neither, the actor update above still stands.
  if ( message.canUserModify(game.user, "update") ) {
    await message.update({[`flags.${FLAG}.applied.stress`]: true});
    await refreshCard(message);
  }
}

/** Handle the "apply break" button: the Conditions, Addictions and Stress a Break brought are put on the actor. */
async function onApplyBreak(message, button) {
  const data = message.getFlag(FLAG, "card");
  const applied = message.getFlag(FLAG, "applied") ?? {};
  if ( applied.break || !data.breakResult ) return;
  const actor = await fromUuid(data.actorUuid);
  if ( !actor?.isOwner ) return ui.notifications.warn(t("ALIENSUN.Roll.NotOwner"));
  button.disabled = true;
  const before = actor.system.stress.value;
  await applyBreak(actor, data.breakResult);
  if ( before < 100 && actor.system.stress.value >= 100 ) await rollBreakingPoint(actor);
  if ( message.canUserModify(game.user, "update") ) {
    await message.update({[`flags.${FLAG}.applied.break`]: true});
    await refreshCard(message);
  }
}

/** Handle the "apply damage" button: the target takes the hit and its armor wears. */
async function onApplyDamage(message, button) {
  const data = message.getFlag(FLAG, "card");
  const applied = message.getFlag(FLAG, "applied") ?? {};
  if ( applied.damage || !data.attack?.apply ) return;
  const {targetUuid, location, hp, armorLoss} = data.attack.apply;
  const target = await fromUuid(targetUuid);
  const actor = target?.actor ?? target;
  if ( !actor?.isOwner ) return ui.notifications.warn(t("ALIENSUN.Attack.NotOwner"));
  button.disabled = true;
  await actor.applyDamage({location, hp, armorLoss});
  ui.notifications.info(game.i18n.format("ALIENSUN.Attack.DamageApplied", {name: actor.name, hp}));
  if ( message.canUserModify(game.user, "update") ) {
    await message.update({[`flags.${FLAG}.applied.damage`]: true});
    await refreshCard(message);
  }
}

/** Wire up chat card buttons. Called from the renderChatMessageHTML hook. */
export function activateCardListeners(message, html) {
  if ( !message.getFlag(FLAG, "card") ) return;
  html.querySelectorAll("[data-action='applyDamage']").forEach(button => {
    button.addEventListener("click", event => {
      event.preventDefault();
      onApplyDamage(message, button);
    });
  });
  html.querySelectorAll("[data-action='applyBreak']").forEach(button => {
    button.addEventListener("click", event => {
      event.preventDefault();
      onApplyBreak(message, button);
    });
  });
  html.querySelectorAll("[data-action='applyStress']").forEach(button => {
    button.addEventListener("click", event => {
      event.preventDefault();
      onApplyStress(message, button);
    });
  });
}
