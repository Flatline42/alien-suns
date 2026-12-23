import {DEFAULT_DIFFICULTY, DIFFICULTIES} from "../config/rules.mjs";
import {attributeDM, difficultyMod, parseModifiers, targetNumber} from "./engine.mjs";

const {DialogV2} = foundry.applications.api;
const {renderTemplate} = foundry.applications.handlebars;
const {FormDataExtended} = foundry.applications.ux;

const signed = n => (n > 0 ? `+${n}` : `${n}`);

/**
 * Show the roll dialog and resolve with the player's choices, or null if cancelled.
 * Two modes: a normal difficulty roll, or an opposed roll against another character's skill.
 * @returns {Promise<{mode: string, difficulty: string, opposing: number, modifiers: number, spend: number}|null>}
 */
export async function promptRollDialog(ctx) {
  const content = await renderTemplate("systems/alien-suns/templates/dialog/roll-dialog.hbs", {
    ...ctx,
    dmLabel: signed(ctx.dm),
    difficulties: DIFFICULTIES.map(d => ({
      key: d.key, selected: d.key === DEFAULT_DIFFICULTY,
      label: `${game.i18n.localize(`ALIENSUN.Difficulty.${d.key}`)} (${signed(d.mod)})`
    })),
    canSpend: ctx.spendMax > 0,
    hasStressDice: ctx.stressDice > 0
  });

  /** Read the form. */
  const read = form => {
    const data = new FormDataExtended(form).object;
    const mode = data.mode === "opposed" ? "opposed" : "difficulty";
    return {
      mode,
      difficulty: data.difficulty || DEFAULT_DIFFICULTY,
      opposing: Math.max(0, Math.trunc(Number(data.opposing) || 0)),
      modifiers: parseModifiers(data.modifiers),
      spend: Math.max(0, Math.min(ctx.spendMax, Math.trunc(Number(data.spend) || 0)))
    };
  };

  /** Show or hide the mode-specific rows, then update the target number and the spend preview. */
  const update = form => {
    const c = read(form);
    form.querySelectorAll("[data-mode]").forEach(el => { el.hidden = el.dataset.mode !== c.mode; });
    const t = targetNumber({
      mode: c.mode, base: ctx.base, dm: ctx.dm, difficulty: difficultyMod(c.difficulty), opposing: c.opposing,
      modifiers: c.modifiers, spend: c.spend, pain: ctx.pain
    });
    form.querySelector("[data-target]").textContent = t.total;
    const preview = form.querySelector("[data-spend-preview]");
    if ( preview ) {
      const after = ctx.attributeActive - c.spend;
      const dmAfter = attributeDM(after);
      preview.textContent = c.spend
        ? game.i18n.format("ALIENSUN.Roll.SpendPreview", {
          abbr: ctx.attributeAbbr, before: ctx.attributeActive, after, dmBefore: signed(ctx.dm), dmAfter: signed(dmAfter)
        })
        : game.i18n.format("ALIENSUN.Roll.SpendNone", {abbr: ctx.attributeAbbr, active: ctx.attributeActive});
      preview.classList.toggle("depleting", c.spend > 0);
    }
  };

  return DialogV2.wait({
    window: {title: game.i18n.format("ALIENSUN.Roll.Title", {label: ctx.label}), icon: "fa-solid fa-dice-d20"},
    classes: ["alien-suns", "roll-dialog"],
    position: {width: 440},
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const form = dialog.element.querySelector("form");
      form.addEventListener("input", () => update(form));
      form.addEventListener("change", () => update(form));
      form.addEventListener("submit", e => e.preventDefault());
      update(form);
    },
    buttons: [
      {
        action: "roll", label: "ALIENSUN.Roll.Roll", icon: "fa-solid fa-dice-d20", default: true,
        callback: (event, button) => read(button.form)
      },
      {action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark", callback: () => null}
    ]
  });
}
