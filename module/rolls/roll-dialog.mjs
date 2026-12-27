import {DEFAULT_DIFFICULTY, DIFFICULTIES} from "../config/rules.mjs";
import {attributeDM, clampSpend, difficultyMod, parseModifiers, targetNumber} from "./engine.mjs";

const {DialogV2} = foundry.applications.api;
const {renderTemplate} = foundry.applications.handlebars;
const {FormDataExtended} = foundry.applications.ux;

const signed = n => (n > 0 ? `+${n}` : `${n}`);

/**
 * Show the roll dialog and resolve with the player's choices, or null if cancelled.
 * Two modes: a normal difficulty roll, or an opposed roll against another character's skill.
 * @returns {Promise<{mode: string, difficulty: string, opposing: number, modifiers: number, spend: Object<string, number>}|null>}
 */
export async function promptRollDialog(ctx) {
  const content = await renderTemplate("systems/alien-suns/templates/dialog/roll-dialog.hbs", {
    ...ctx,
    dmLabel: signed(ctx.dm),
    difficulties: DIFFICULTIES.map(d => ({
      key: d.key, selected: d.key === DEFAULT_DIFFICULTY,
      label: `${game.i18n.localize(`ALIENSUN.Difficulty.${d.key}`)} (${signed(d.mod)})`
    })),
    canSpend: ctx.spendable.length > 0,
    hasTools: (ctx.tools ?? []).length > 0,
    hasStressDice: ctx.stressDice > 0
  });

  /** Read the form. */
  const available = Object.fromEntries(ctx.spendable.map(s => [s.key, s.active]));
  const read = form => {
    const data = new FormDataExtended(form.closest("form") ?? form).object;
    const wanted = {};
    form.querySelectorAll("input[data-spend]").forEach(input => { wanted[input.dataset.spend] = input.value; });
    const mode = data.mode === "opposed" ? "opposed" : "difficulty";
    return {
      mode,
      difficulty: data.difficulty || DEFAULT_DIFFICULTY,
      opposing: Math.max(0, Math.trunc(Number(data.opposing) || 0)),
      modifiers: parseModifiers(data.modifiers),
      tool: data.tool || "",
      spend: clampSpend(wanted, available)
    };
  };

  /** Show or hide the mode-specific rows, then update the target number and the spend preview. */
  const update = form => {
    const c = read(form);
    form.querySelectorAll("[data-mode]").forEach(el => { el.hidden = el.dataset.mode !== c.mode; });
    const tool = (ctx.tools ?? []).find(x => x.id === c.tool);
    form.querySelector("[data-tool-note]")?.replaceChildren(tool ? game.i18n.format("ALIENSUN.Roll.ToolNote", {
      quality: signed(tool.quality), condition: signed(tool.condition)
    }) : "");
    const t = targetNumber({
      mode: c.mode, base: ctx.base, dm: ctx.dm, difficulty: difficultyMod(c.difficulty), opposing: c.opposing,
      modifiers: c.modifiers + (tool?.total ?? 0), spend: Object.values(c.spend).reduce((a, b) => a + b, 0), pain: ctx.pain
    });
    form.querySelector("[data-target]").textContent = t.total;
    // Each attribute shows what it would drop to. The total is limited to the points allowed per roll.
    for ( const s of ctx.spendable ) {
      const points = c.spend[s.key] ?? 0;
      const preview = form.querySelector(`[data-spend-preview="${s.key}"]`);
      if ( !preview ) continue;
      const after = s.active - points;
      preview.textContent = points
        ? game.i18n.format("ALIENSUN.Roll.SpendPreview", {
          abbr: s.abbr, before: s.active, after, dmBefore: signed(s.dm), dmAfter: signed(attributeDM(after))
        })
        : game.i18n.format("ALIENSUN.Roll.SpendNone", {abbr: s.abbr, active: s.active});
      preview.classList.toggle("depleting", points > 0);
    }
    const total = Object.values(c.spend).reduce((a, b) => a + b, 0);
    const totalEl = form.querySelector("[data-spend-total]");
    if ( totalEl ) totalEl.textContent = game.i18n.format("ALIENSUN.Roll.SpendTotal", {total, max: ctx.spendMax});
  };

  return DialogV2.wait({
    window: {title: game.i18n.format("ALIENSUN.Roll.Title", {label: ctx.label}), icon: "fa-solid fa-dice-d20"},
    classes: ["alien-suns", "roll-dialog"],
    position: {width: 440},
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const form = dialog.element.querySelector(".roll-form");
      form.addEventListener("input", () => update(form));
      form.addEventListener("change", () => update(form));
      update(form);
    },
    buttons: [
      {
        action: "roll", label: "ALIENSUN.Roll.Roll", icon: "fa-solid fa-dice-d20", default: true,
        callback: (event, button) => read(button.form)
      },
      {action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark", callback: () => false}
    ]
  });
}
