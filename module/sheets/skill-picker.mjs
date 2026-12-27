import {ATTRIBUTES} from "../config/rules.mjs";
import {entryAttributes, loadSkills} from "../data/library.mjs";

const {DialogV2} = foundry.applications.api;
const esc = foundry.utils.escapeHTML;

/**
 * Let the player choose skills from the skill list to add to a character.
 * @param {object} options
 * @param {Set<string>} [options.owned]    Names of skills the character already has; they are left out.
 * @param {string} [options.group]         An attribute group (physical, mental, social, awareness) to start filtered to.
 * @returns {Promise<object[]|"blank"|null>}  The chosen list entries, "blank" for a custom skill, or null if cancelled.
 */
export async function pickSkills({owned = new Set(), group = ""} = {}) {
  const list = (await loadSkills()).filter(s => !owned.has(s.n));
  const categories = [...new Set(list.map(s => s.c))].sort();
  const inGroup = s => !group || entryAttributes(s).some(k => ATTRIBUTES[k].group === group);

  const options = list.map((s, i) => {
    const attrs = entryAttributes(s).map(k => ATTRIBUTES[k].abbr);
    const label = `${s.n} \u2014 ${s.c} (${attrs.length > 4 ? game.i18n.localize("ALIENSUN.Skill.AnyAttribute") : attrs.join(" / ")})`;
    return `<option value="${i}" data-category="${esc(s.c)}" data-search="${esc((s.n + " " + s.c).toLowerCase())}" data-group="${inGroup(s) ? 1 : 0}" title="${esc(s.d ?? "")}">${esc(label)}</option>`;
  }).join("");

  const content = `<form class="skill-picker">
    <div class="row">
      <input type="search" name="search" placeholder="${game.i18n.localize("ALIENSUN.Skill.Search")}" autocomplete="off">
      <select name="category"><option value="">${game.i18n.localize("ALIENSUN.Skill.AllCategories")}</option>${categories.map(c => `<option>${esc(c)}</option>`).join("")}</select>
    </div>
    ${group ? `<label class="checkbox"><input type="checkbox" name="onlyGroup" checked> ${game.i18n.format("ALIENSUN.Skill.OnlyGroup", {group: game.i18n.localize(`ALIENSUN.Group.${group}`)})}</label>` : ""}
    <select name="skills" multiple size="14">${options}</select>
    <p class="hint">${game.i18n.localize("ALIENSUN.Skill.PickHint")}</p>
  </form>`;

  return DialogV2.wait({
    window: {title: game.i18n.localize("ALIENSUN.Skill.Add"), icon: "fa-solid fa-plus"},
    classes: ["alien-suns", "skill-picker-dialog"],
    position: {width: 560},
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const form = dialog.element.querySelector("form");
      const filter = () => {
        const text = form.elements.search.value.trim().toLowerCase();
        const category = form.elements.category.value;
        const onlyGroup = form.elements.onlyGroup?.checked;
        for ( const option of form.elements.skills.options ) {
          option.hidden = (text && !option.dataset.search.includes(text))
            || (category && option.dataset.category !== category)
            || (onlyGroup && option.dataset.group !== "1");
        }
      };
      form.addEventListener("input", filter);
      form.addEventListener("submit", e => e.preventDefault());
      filter();
    },
    buttons: [
      {
        action: "add", label: "ALIENSUN.Skill.AddChosen", icon: "fa-solid fa-plus", default: true,
        callback: (event, button) => Array.from(button.form.elements.skills.selectedOptions).map(o => list[Number(o.value)])
      },
      {action: "blank", label: "ALIENSUN.Skill.AddCustom", icon: "fa-solid fa-pen", callback: () => "blank"},
      {action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark", callback: () => null}
    ]
  });
}
