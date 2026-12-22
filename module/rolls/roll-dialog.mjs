import {DEFAULT_DIFFICULTY, DIFFICULTIES} from "../config/rules.mjs";
import {difficultyMod, parseModifiers, targetNumber} from "./engine.mjs";

const {DialogV2} = foundry.applications.api;
const {renderTemplate} = foundry.applications.handlebars;
const {FormDataExtended} = foundry.applications.ux;

/**
 * Show the roll dialog and resolve with the player's choices, or null if cancelled.
 * @returns {Promise<{difficulty: string, modifiers: number, spend: Record<string, number>}|null>}
 */
export async function promptRollDialog(ctx) {
  const content = await renderTemplate("systems/alien-suns/templates/dialog/roll-dialog.hbs", {
    ...ctx,
    difficulties: DIFFICULTIES.map(d => ({
      key: d.key, mod: d.mod,
      label: `${game.i18n.localize(`ALIENSUN.Difficulty.${d.key}`)} (${d.mod >= 0 ? "+" : ""}${d.mod})`,
      selected: d.key === DEFAULT_DIFFICULTY
    })),
    spendRows: Object.entries(ctx.spendable).map(([key, max]) => ({
      key, max, label: game.i18n.localize(`ALIENSUN.Attribute.${key}`)
    })),
    canSpend: Object.keys(ctx.spendable).length > 0
  });

  /** Read the form and compute the target number. */
  const read = form => {
    const data = new FormDataExtended(form).object;
    const spend = {};
    for ( const [key, max] of Object.entries(ctx.spendable) ) {
      spend[key] = Math.max(0, Math.min(max, Math.trunc(Number(data[`spend.${key}`]) || 0)));
    }
    const difficulty = data.difficulty || DEFAULT_DIFFICULTY;
    const modifiers = parseModifiers(data.modifiers);
    return {difficulty, modifiers, spend};
  };

  const update = form => {
    const {difficulty, modifiers, spend} = read(form);
    const spendTotal = Object.values(spend).reduce((a, b) => a + b, 0);
    const t = targetNumber({
      base: ctx.base, dm: ctx.dm, difficulty: difficultyMod(difficulty), modifiers, spend: spendTotal, pain: ctx.pain
    });
    form.querySelector("[data-target]").textContent = t.total;
  };

  return DialogV2.wait({
    window: {title: game.i18n.format("ALIENSUN.Roll.Title", {label: ctx.label}), icon: "fa-solid fa-dice-d20"},
    classes: ["alien-suns", "roll-dialog"],
    position: {width: 420},
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const form = dialog.element.querySelector("form");
      form.addEventListener("input", () => update(form));
      form.addEventListener("change", () => update(form));
      update(form);
      // Enter confirms instead of reloading the page.
      form.addEventListener("submit", e => e.preventDefault());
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
