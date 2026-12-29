import {CONDITIONS, DEFAULT_QUALITY, QUALITIES} from "../config/rules.mjs";
import {loadReference} from "../data/library.mjs";
import {ENHANCEMENT_EFFECTS} from "../rules/enh-effects.mjs";
import {empathyLoss, whatIsNeeded} from "../rules/enh.mjs";

const {DialogV2} = foundry.applications.api;
const {FormDataExtended} = foundry.applications.ux;
const t = key => game.i18n.localize(key);

const options = (list, selected) => list.map(([value, label]) => `<option value="${foundry.utils.escapeHTML(value)}" ${value === selected ? "selected" : ""}>${foundry.utils.escapeHTML(label)}</option>`).join("");

/**
 * Ask which Enhancement to fit: from the list, with its Quality, Condition and (where it has one) its side or kind.
 * @param {Actor} actor  Whose Enhancements decide what can be fitted (some need another one first).
 * @returns {Promise<{entry: object, quality: string, condition: string, choice: string, takeEmpathy: boolean}|null>}
 */
export async function pickEnhancement(actor) {
  const list = await loadReference("enh");
  const have = actor.items.filter(i => i.type === "enhancement" && i.system.enhancement).map(i => ({e: i.system.enhancement}));
  const kinds = Object.fromEntries(list.map(e => [e.t, true]));
  const byKind = Object.keys(kinds).map(kind => `<optgroup label="${t(`ALIENSUN.Enhancement.Type_${kind}`)}">${list.filter(e => e.t === kind)
    .map(e => `<option value="${foundry.utils.escapeHTML(e.n)}">${foundry.utils.escapeHTML(e.n)} (${e.cost})</option>`).join("")}</optgroup>`).join("");
  const content = `<form class="enhancement-picker">
    <div class="row input"><label>${t("ALIENSUN.Enhancement.Heading")}</label><select name="name">${byKind}</select></div>
    <p class="hint" data-about></p>
    <div class="row input"><label>${t("ALIENSUN.Gear.Quality")}</label><select name="quality">${options(QUALITIES.map(q => [q.key, t(`ALIENSUN.Quality.${q.key}`)]), DEFAULT_QUALITY)}</select></div>
    <div class="row input"><label>${t("ALIENSUN.Gear.Condition")}</label><select name="condition">${options(CONDITIONS.map(c => [c.key, t(`ALIENSUN.Condition.${c.key}`)]), "new")}</select></div>
    <div class="row input" data-choice><label>${t("ALIENSUN.Enhancement.Choice")}</label><select name="choice"></select></div>
    <div class="row input"><label><input type="checkbox" name="takeEmpathy" checked> ${t("ALIENSUN.Enhancement.TakeEmpathy")}</label></div>
  </form>`;
  return DialogV2.wait({
    window: {title: t("ALIENSUN.Enhancement.FitTitle"), icon: "fa-solid fa-microchip"},
    classes: ["alien-suns", "roll-dialog"],
    position: {width: 460},
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const form = dialog.element.querySelector("form");
      // The side or kind list is rebuilt only when the Enhancement itself changes, so choosing a side (or a Quality) keeps it.
      const update = () => {
        const entry = list.find(e => e.n === form.elements.name.value);
        const fx = ENHANCEMENT_EFFECTS[entry.n] || {};
        const why = whatIsNeeded({mods: have}, entry, list);
        form.querySelector("[data-about]").textContent = why ? game.i18n.format("ALIENSUN.Enhancement.Needs", {why}) : `${entry.d} ${entry.m}`;
        const choices = Array.isArray(fx.o) ? fx.o : [];
        form.querySelector("[data-choice]").hidden = !choices.length;
        form.elements.choice.innerHTML = options(choices.map(c => [c, c]), choices[0]);
        dialog.element.querySelector("button[data-action=fit]").disabled = !!why;
      };
      form.addEventListener("change", event => { if ( event.target.name === "name" ) update(); });
      update();
    },
    buttons: [
      {action: "fit", label: "ALIENSUN.Enhancement.Fit", icon: "fa-solid fa-check", default: true, callback: (event, button) => {
        const data = new FormDataExtended(button.form).object;
        return {entry: list.find(e => e.n === data.name), quality: data.quality, condition: data.condition, choice: data.choice || "", takeEmpathy: !!data.takeEmpathy};
      }},
      {action: "cancel", label: "ALIENSUN.Builder.Cancel", icon: "fa-solid fa-xmark", callback: () => null}
    ]
  });
}

/** The Empathy an Enhancement costs, rolled with Foundry's dice. */
export async function rollEmpathyLoss(entry) {
  const loss = empathyLoss(entry);
  if ( !loss.n ) return loss.add;
  const roll = await new Roll(`${loss.n}d${loss.s}${loss.add ? `+${loss.add}` : ""}`).evaluate();
  await roll.toMessage({flavor: `${entry.n}: ${t("ALIENSUN.Enhancement.Empathy")}`});
  return roll.total;
}
