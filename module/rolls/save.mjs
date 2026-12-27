import {DEFAULT_DIFFICULTY, DIFFICULTIES} from "../config/rules.mjs";
import {loadReference} from "../data/library.mjs";
import {composureCost, isHardened, SAVES_FOR_TOLERANCE, triggerKey} from "../rules/stress.mjs";
import {difficultyMod, parseModifiers, resolveRoll, targetNumber} from "./engine.mjs";
import {rollD100} from "./check.mjs";
import {postRollCard} from "./roll-card.mjs";
import {diceRoller, rollBreak} from "./stress.mjs";

const {DialogV2} = foundry.applications.api;
const {renderTemplate} = foundry.applications.handlebars;
const {FormDataExtended} = foundry.applications.ux;

const t = key => game.i18n.localize(key);
const f = (key, data) => game.i18n.format(key, data);
const signed = n => (n > 0 ? `+${n}` : `${n}`);

/** How many times the actor has saved against a trigger. */
const savedCount = (actor, trigger) => actor.system.saves.find(s => s.trigger === triggerKey(trigger))?.count ?? 0;

/**
 * Make a Composure save against a source of stress. A pass or a fail costs a different amount of Stress, except for
 * a character hardened to the trigger or who has saved against it three times, who always takes the lowest.
 * @param {Actor} actor
 */
export async function performSave(actor) {
  const triggers = await loadReference("stressors");
  const comp = actor.system.attributes.comp;
  const groups = [...new Set(triggers.map(x => x.g))].map(g => ({
    label: g, triggers: triggers.map((x, index) => ({...x, index})).filter(x => x.g === g)
  }));

  const content = await renderTemplate("systems/alien-suns/templates/dialog/save-dialog.hbs", {
    actor, base: comp.active, dmLabel: signed(comp.dm), pain: actor.pain, groups,
    difficulties: DIFFICULTIES.map(d => ({
      key: d.key, selected: d.key === DEFAULT_DIFFICULTY, label: `${t(`ALIENSUN.Difficulty.${d.key}`)} (${signed(d.mod)})`
    }))
  });

  const read = form => {
    const data = new FormDataExtended(form.closest("form") ?? form).object;
    return {trigger: triggers[Number(data.trigger)], difficulty: data.difficulty || DEFAULT_DIFFICULTY, modifiers: parseModifiers(data.modifiers)};
  };
  const update = form => {
    const c = read(form);
    const target = targetNumber({base: comp.active, dm: comp.dm, difficulty: difficultyMod(c.difficulty), modifiers: c.modifiers, pain: actor.pain});
    form.querySelector("[data-target]").textContent = target.total;
    form.querySelector("[data-trigger-description]").textContent = c.trigger.d;
    form.querySelector("[data-cost]").textContent = f("ALIENSUN.Stress.Cost", {ok: c.trigger.ok, fail: c.trigger.fail});
    const hardened = isHardened(actor.system.hardened, c.trigger), saved = savedCount(actor, c.trigger);
    form.querySelector("[data-tolerance]").textContent = hardened ? t("ALIENSUN.Stress.IsHardened")
      : f("ALIENSUN.Stress.SavedTimes", {saved: Math.min(saved, SAVES_FOR_TOLERANCE), max: SAVES_FOR_TOLERANCE});
  };

  const choice = await DialogV2.wait({
    window: {title: t("ALIENSUN.Stress.SaveTitle"), icon: "fa-solid fa-brain"},
    classes: ["alien-suns", "roll-dialog"],
    position: {width: 460},
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const form = dialog.element.querySelector(".save-form");
      form.addEventListener("input", () => update(form));
      form.addEventListener("change", () => update(form));
      update(form);
    },
    buttons: [
      {action: "roll", label: "ALIENSUN.Roll.Roll", icon: "fa-solid fa-dice-d20", default: true, callback: (event, button) => read(button.form)},
      {action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark", callback: () => false}
    ]
  });
  if ( !choice ) return null;

  const {trigger} = choice;
  const target = targetNumber({base: comp.active, dm: comp.dm, difficulty: difficultyMod(choice.difficulty), modifiers: choice.modifiers, pain: actor.pain});
  // A save has no stress dice, so only a natural 100 can Break.
  const {roll, d100} = await rollD100({dice: 0});
  const result = resolveRoll(target.total, d100);
  const rolls = [roll];
  const cost = composureCost(trigger, {success: result.success, hardened: actor.system.hardened, saved: savedCount(actor, trigger)}, diceRoller(rolls));

  const notes = [];
  if ( cost.hardened ) notes.push(t("ALIENSUN.Stress.HardenedNote"));
  else if ( cost.tolerant ) notes.push(t("ALIENSUN.Stress.ToleranceNote"));
  if ( cost.countSave ) {
    const saves = actor.system.saves.map(s => ({trigger: s.trigger, count: s.count}));
    const entry = saves.find(s => s.trigger === triggerKey(trigger));
    if ( entry ) entry.count++;
    else saves.push({trigger: triggerKey(trigger), count: 1});
    await actor.update({"system.saves": saves});
    notes.push(f("ALIENSUN.Stress.SavesCounted", {saved: (entry ?? saves.at(-1)).count, max: SAVES_FOR_TOLERANCE}));
  }
  notes.push(f("ALIENSUN.Stress.Taken", {amount: cost.amount, stress: cost.stress}));

  const breakResult = result.break.count ? await rollBreak(actor, result.break.count, rolls) : null;

  await postRollCard({
    actor, roll: rolls, result, target, label: f("ALIENSUN.Stress.SaveLabel", {trigger: `${trigger.g}: ${trigger.n}`}),
    attributeKey: "comp", isSkill: false, difficulty: choice.difficulty, notes, stress: cost.stress, breakResult
  });
  return {result, cost};
}
