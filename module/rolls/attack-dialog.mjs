import {DEFAULT_DIFFICULTY, DIFFICULTIES} from "../config/rules.mjs";
import {attributeDM, clampSpend, difficultyMod, parseModifiers, targetNumber} from "./engine.mjs";

const {DialogV2} = foundry.applications.api;
const {renderTemplate} = foundry.applications.handlebars;
const {FormDataExtended} = foundry.applications.ux;

const signed = n => (n > 0 ? `+${n}` : `${n}`);

/**
 * Ask how an attack is made.
 * @param {object} ctx  See performAttack. `modifiers({range, mode})` gives the attack's own modifiers and any error.
 * @returns {Promise<object|null>}  The choices, or null if cancelled.
 */
export async function promptAttackDialog(ctx) {
  const content = await renderTemplate("systems/alien-suns/templates/dialog/attack-dialog.hbs", {
    ...ctx,
    difficulties: DIFFICULTIES.map(d => ({
      key: d.key, selected: d.key === DEFAULT_DIFFICULTY,
      label: `${game.i18n.localize(`ALIENSUN.Difficulty.${d.key}`)} (${signed(d.mod)})`
    })),
    hasStressDice: ctx.stressDice > 0
  });

  const skillOf = id => ctx.skills.find(s => s.id === id) ?? ctx.skills[0];

  /** Read the form. Spend boxes that do not belong to the chosen skill are ignored. */
  const read = form => {
    const data = new FormDataExtended(form.closest("form") ?? form).object;
    const skill = skillOf(data.skill);
    const available = {}, wanted = {};
    form.querySelectorAll("input[data-spend]").forEach(input => {
      const row = input.closest("[data-for]");
      if ( !row.dataset.for.split(" ").includes(skill.id) ) return;
      wanted[input.dataset.spend] = input.value;
      available[input.dataset.spend] = ctx.spendAttributes.find(a => a.key === input.dataset.spend)?.active ?? 0;
    });
    return {
      skill, mode: data.mode || "single", range: Number(data.range) || 0, location: data.location,
      targetAR: Math.max(0, Math.trunc(Number(data.targetAR) || 0)), targetClass: Math.max(0, Math.trunc(Number(data.targetClass) || 0)),
      difficulty: data.difficulty || DEFAULT_DIFFICULTY, modifiers: parseModifiers(data.modifiers),
      spend: clampSpend(wanted, available)
    };
  };

  // A gun held to strike is used within a metre or so. Choosing that puts the range at Melee or closer; choosing a way of
  // shooting again puts "Strike with the weapon" back to a single shot and the range out of Point Blank (as the app does).
  let wasClubbed = false;
  const keepStrikingRange = form => {
    const pick = read(form);
    const clubbed = !!ctx.clubbed?.({skill: {name: pick.skill.name, category: pick.skill.category}, mode: pick.mode});
    const range = form.querySelector("[name=range]"), modeSelect = form.querySelector("[name=mode]");
    if ( clubbed && Number(range.value) > 1 ) range.value = "1";
    else if ( !clubbed && wasClubbed ) {
      if ( pick.mode === "club" && modeSelect ) modeSelect.value = "single";
      if ( Number(range.value) < 2 ) range.value = "2";
    }
    wasClubbed = clubbed;
  };

  const update = form => {
    if ( ctx.clubbed ) keepStrikingRange(form);
    const c = read(form);
    form.querySelector("[data-skill-attribute]").textContent = `${c.skill.abbr} ${c.skill.active}`;
    form.querySelector("[data-skill-dm]").textContent = signed(c.skill.dm);
    const attack = ctx.modifiers({range: c.range, mode: c.mode, skill: {name: c.skill.name, category: c.skill.category}});
    const attackTotal = attack.parts.reduce((t, p) => t + p.value, 0);
    const spent = Object.values(c.spend).reduce((a, b) => a + b, 0);
    const t = targetNumber({
      base: c.skill.level, dm: c.skill.dm, difficulty: difficultyMod(c.difficulty), modifiers: c.modifiers + attackTotal,
      spend: spent, pain: ctx.pain
    });
    form.querySelector("[data-target]").textContent = t.total;
    form.querySelector("[data-attack-parts]").innerHTML = attack.parts
      .map(p => `<li><span>${game.i18n.localize(`ALIENSUN.Attack.Part.${p.key}`)}</span><span>${signed(p.value)}</span></li>`).join("");
    const error = form.querySelector("[data-attack-error]");
    error.hidden = !attack.error;
    error.textContent = attack.error ? game.i18n.localize(`ALIENSUN.Attack.Error.${attack.error}`) : "";
    const roll = form.closest(".window-content")?.querySelector("button[data-action='roll']")
      ?? form.closest("dialog")?.querySelector("button[data-action='roll']");
    if ( roll ) roll.disabled = !!attack.error;

    // Spend rows belong to the chosen skill.
    form.querySelectorAll("[data-for]").forEach(el => { el.hidden = !el.dataset.for.split(" ").includes(c.skill.id); });
    for ( const s of ctx.spendAttributes ) {
      const preview = form.querySelector(`[data-spend-preview="${s.key}"]`);
      if ( !preview || preview.hidden ) continue;
      const points = c.spend[s.key] ?? 0;
      const after = s.active - points;
      preview.textContent = points
        ? game.i18n.format("ALIENSUN.Roll.SpendPreview", {abbr: s.abbr, before: s.active, after, dmBefore: signed(s.dm), dmAfter: signed(attributeDM(after))})
        : game.i18n.format("ALIENSUN.Roll.SpendNone", {abbr: s.abbr, active: s.active});
      preview.classList.toggle("depleting", points > 0);
    }
    const totalEl = form.querySelector("[data-spend-total]");
    if ( totalEl ) totalEl.textContent = game.i18n.format("ALIENSUN.Roll.SpendTotal", {total: spent, max: ctx.spendMax});
  };

  return DialogV2.wait({
    window: {title: game.i18n.format("ALIENSUN.Attack.Title", {weapon: ctx.weaponName, name: ctx.actor.name}), icon: "fa-solid fa-crosshairs"},
    classes: ["alien-suns", "roll-dialog"],
    position: {width: 540},
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const form = dialog.element.querySelector(".roll-form");
      form.addEventListener("input", () => update(form));
      form.addEventListener("change", () => update(form));
      update(form);
    },
    buttons: [
      {action: "roll", label: "ALIENSUN.Attack.Roll", icon: "fa-solid fa-crosshairs", default: true, callback: (event, button) => read(button.form)},
      {action: "cancel", label: "ALIENSUN.Builder.Cancel", icon: "fa-solid fa-xmark", callback: () => false}
    ]
  });
}
