import {loadGear} from "../data/library.mjs";

const {DialogV2} = foundry.applications.api;
const esc = foundry.utils.escapeHTML;

/** The kinds of gear in the catalogue: the list file, the item type it makes. */
const KINDS = [["weapons", "weapon"], ["armor", "armor"], ["items", "gear"]];

/**
 * Let the player choose gear from the catalogue.
 * @returns {Promise<{type: string, entry: object}[]|"blank"|null>}  The chosen entries, "blank" for a custom item, or
 *                                                                    null if cancelled.
 */
export async function pickGear() {
  const catalogue = await loadGear();
  const all = KINDS.flatMap(([file, type]) => catalogue[file].map(entry => ({type, entry})));
  const options = all.map(({type, entry}, i) => {
    const note = type === "weapon" ? (entry.k === "gun" ? "gun" : "melee") : type === "armor" ? `Class ${entry.cl}` : "";
    const label = `${entry.n}${note ? ` (${note})` : ""} \u2014 ${entry.price} cr`;
    return `<option value="${i}" data-type="${type}" data-search="${esc(entry.n.toLowerCase())}" title="${esc(entry.d ?? "")}">${esc(label)}</option>`;
  }).join("");

  const kindOptions = KINDS.map(([, type]) => `<option value="${type}">${game.i18n.localize(`ALIENSUN.Gear.Kind.${type}`)}</option>`).join("");
  const content = `<form class="skill-picker">
    <div class="row">
      <input type="search" name="search" placeholder="${game.i18n.localize("ALIENSUN.Gear.Search")}" autocomplete="off">
      <select name="kind"><option value="">${game.i18n.localize("ALIENSUN.Gear.AllKinds")}</option>${kindOptions}</select>
    </div>
    <select name="gear" multiple size="14">${options}</select>
    <p class="hint">${game.i18n.localize("ALIENSUN.Skill.PickHint")}</p>
  </form>`;

  return DialogV2.wait({
    window: {title: game.i18n.localize("ALIENSUN.Gear.Add"), icon: "fa-solid fa-plus"},
    classes: ["alien-suns", "skill-picker-dialog"],
    position: {width: 560},
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const form = dialog.element.querySelector("form");
      const list = form.elements.gear;
      const filter = () => {
        const text = form.elements.search.value.trim().toLowerCase();
        const kind = form.elements.kind.value;
        for ( const option of list.options ) {
          const show = (!text || option.dataset.search.includes(text)) && (!kind || option.dataset.type === kind);
          option.hidden = !show;
          if ( !show ) option.selected = false;
        }
      };
      form.elements.search.addEventListener("input", filter);
      form.elements.kind.addEventListener("change", filter);
      form.addEventListener("submit", e => e.preventDefault());
    },
    buttons: [
      {
        action: "add", label: "ALIENSUN.Skill.AddChosen", icon: "fa-solid fa-plus", default: true,
        callback: (event, button) => Array.from(button.form.elements.gear.selectedOptions).map(o => all[Number(o.value)])
      },
      {action: "blank", label: "ALIENSUN.Gear.AddCustom", icon: "fa-solid fa-pen", callback: () => "blank"},
      {action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark", callback: () => null}
    ]
  });
}
