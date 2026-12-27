import {loadStressTables} from "../data/library.mjs";
import {applyEvents, breakOutcome} from "../rules/stress.mjs";

const t = key => game.i18n.localize(key);
const f = (key, data) => game.i18n.format(key, data);

/** What the Break rules read from an actor. */
export function mindState(actor) {
  const s = actor.system;
  return {
    conditions: s.conditions.map(c => ({name: c.name, form: c.form, effect: c.effect})),
    addictions: s.addictions.map(a => ({name: a.name, cat: a.cat, cap: a.cap, potency: a.potency, withdrawal: a.withdrawal, cost: a.cost})),
    empathy: s.attributes.emp.value, conviction: s.attributes.conv.value
  };
}

/** A dice roller for the pure rules: rolls Foundry dice straight away and collects them to show in chat. */
export function diceRoller(rolls) {
  return sides => {
    const roll = new Roll(`1d${sides}`).evaluateSync();
    rolls.push(roll);
    return roll.total;
  };
}

/**
 * Roll what a Break brings, ready to be shown on a card and applied later.
 * @param {Actor} actor
 * @param {number|"breakingPoint"} count  Broken dice.
 * @param {Roll[]} rolls  The dice rolled are added to this list.
 * @returns {Promise<{events: object[], stressGain: number}>}
 */
export async function rollBreak(actor, count, rolls) {
  const tables = await loadStressTables();
  const {events, stressGain} = breakOutcome(count, mindState(actor), tables, diceRoller(rolls));
  return {events, stressGain};
}

/** The chat lines for a Break's events. */
export function breakLines(events) {
  const lines = [];
  for ( const e of events ) {
    switch ( e.type ) {
      case "breakingPoint": lines.push(t("ALIENSUN.Stress.BreakingPoint")); break;
      case "catastrophic": lines.push(f("ALIENSUN.Stress.Catastrophic", e)); break;
      case "reaction":
        lines.push(f("ALIENSUN.Stress.Reaction", e));
        lines.push(e.stress ? f("ALIENSUN.Stress.Hold", e) : f(e.doubled ? "ALIENSUN.Stress.LastsDoubled" : "ALIENSUN.Stress.Lasts", e));
        break;
      case "condition":
        lines.push(e.status === "passes" ? t("ALIENSUN.Stress.Passes")
          : f(e.status === "new" ? "ALIENSUN.Stress.ConditionNew" : "ALIENSUN.Stress.ConditionHeld", {...e, form: t(`ALIENSUN.Stress.Form_${e.form}`)}));
        break;
      case "addiction": lines.push(f(e.status === "new" ? "ALIENSUN.Stress.AddictionNew" : "ALIENSUN.Stress.AddictionRises", e)); break;
      case "numbing": lines.push(f("ALIENSUN.Stress.Numbing", e)); break;
      case "depression": lines.push(f("ALIENSUN.Stress.Depression", e)); break;
    }
  }
  return lines;
}

/**
 * Make a Break's changes on an actor: Conditions, Addictions, lost Empathy or Conviction, and the Stress a Hold costs.
 * Reaching 100 Stress that way brings its own Condition.
 */
export async function applyBreak(actor, {events, stressGain}) {
  const next = applyEvents(mindState(actor), events);
  await actor.update({
    "system.conditions": next.conditions, "system.addictions": next.addictions,
    "system.attributes.emp.value": next.empathy, "system.attributes.conv.value": next.conviction
  });
  if ( stressGain ) await actor.applyStress(stressGain);
}

/** Reaching 100 Stress: a Serious Condition, rolled and applied at once, with a chat card. */
export async function rollBreakingPoint(actor) {
  const rolls = [];
  const result = await rollBreak(actor, "breakingPoint", rolls);
  await applyBreak(actor, result);
  await ChatMessage.create(ChatMessage.applyMode({
    speaker: ChatMessage.getSpeaker({actor}), rolls, sound: CONFIG.sounds.dice,
    content: `<div class="alien-suns bleed-card"><h3>${foundry.utils.escapeHTML(t("ALIENSUN.Stress.BreakingPoint"))}</h3><ul>${breakLines(result.events).slice(1).map(l => `<li>${foundry.utils.escapeHTML(l)}</li>`).join("")}</ul></div>`
  }));
}
