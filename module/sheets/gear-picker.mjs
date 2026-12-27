import {loadGear} from "../data/library.mjs";
import {CATEGORIES, categoryOf} from "../rules/catalogue.mjs";

const {DialogV2} = foundry.applications.api;
const esc = foundry.utils.escapeHTML;
const t = key => game.i18n.localize(key);

/** The kinds of gear in the catalogue: the list file, the item type it makes. */
const KINDS = [["weapons", "weapon"], ["armor", "armor"], ["items", "gear"]];

/** The figures that matter most for a catalogue entry, on one line. */
function details(type, e) {
  if ( type === "weapon" ) {
    return e.k === "gun"
      ? `${t("ALIENSUN.Gear.Class")} ${e.cl}, ${e.dmg} ${t("ALIENSUN.Gear.Damage")}, ${t("ALIENSUN.Gear.Magazine").toLowerCase()} ${e.mag}, ${e.ammo[0]}`
      : `${e.type}, ${e.dmg} ${t("ALIENSUN.Gear.Damage")}, ${t("ALIENSUN.Gear.Class")} ${e.cl}${e.thr ? `, ${t("ALIENSUN.Gear.Thrown").toLowerCase()}` : ""}`;
  }
  if ( type === "armor" ) {
    const ar = e.ar.filter(Boolean);
    return `${t("ALIENSUN.Gear.Class")} ${e.cl}, ${t("ALIENSUN.Gear.AR")} ${ar.length ? Math.max(...ar) : 0}, ${t("ALIENSUN.Gear.Bulk")} ${e.bulk}`;
  }
  return e.size ? `${t("ALIENSUN.Gear.Size")} ${e.size}` : "";
}

/**
 * Let the player choose gear from the catalogue: a large, searchable, sortable table.
 * @returns {Promise<{type: string, entry: object}[]|"blank"|null>}  The chosen entries, "blank" for a custom item, or
 *                                                                    null if cancelled.
 */
export async function pickGear() {
  const catalogue = await loadGear();
  const all = KINDS.flatMap(([file, type]) => catalogue[file].map(entry => ({type, entry})));
  const rows = all.map(({type, entry}, i) => `<tr data-index="${i}" data-type="${type}" data-category="${categoryOf(type, entry)}" data-name="${esc(entry.n.toLowerCase())}"
      data-search="${esc(`${entry.n} ${entry.d ?? ""}`.toLowerCase())}" data-price="${entry.price ?? 0}" title="${esc(entry.d ?? "")}">
    <td class="pick"><input type="checkbox" tabindex="-1"></td>
    <td class="name">${esc(entry.n)}</td>
    <td>${t(`ALIENSUN.Gear.Category.${categoryOf(type, entry)}`)}</td>
    <td class="details">${esc(details(type, entry))}</td>
    <td class="num">${entry.mass ?? ""}</td>
    <td class="num">${entry.price ?? ""}</td>
    <td>${esc(entry.avail ?? "")}</td>
  </tr>`).join("");

  const kindOptions = KINDS.map(([, type]) => `<option value="${type}">${t(`ALIENSUN.Gear.Kind.${type}`)}</option>`).join("");
  const content = `<div class="picker gear-picker">
    <div class="filters">
      <input type="search" name="search" placeholder="${t("ALIENSUN.Gear.Search")}" autocomplete="off" autofocus>
      <select name="kind"><option value="">${t("ALIENSUN.Gear.AllKinds")}</option>${kindOptions}</select>
      <select name="category"></select>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr>
          <th></th><th data-sort="name">${t("ALIENSUN.Skill.Name")}</th><th>${t("ALIENSUN.Gear.Category.label")}</th>
          <th>${t("ALIENSUN.Gear.Details")}</th><th data-sort="mass" class="num">${t("ALIENSUN.Gear.MassShort")}</th>
          <th data-sort="price" class="num">${t("ALIENSUN.Gear.Price")}</th><th>${t("ALIENSUN.Gear.Availability")}</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="none" hidden>${t("ALIENSUN.Gear.NoMatch")}</p>
    </div>
    <p class="hint"><span data-count></span> ${t("ALIENSUN.Gear.PickHint")}</p>
  </div>`;

  return DialogV2.wait({
    window: {title: t("ALIENSUN.Gear.Add"), icon: "fa-solid fa-plus", resizable: true},
    classes: ["alien-suns", "picker-dialog"],
    position: {width: 860, height: "auto"},
    content,
    rejectClose: false,
    render: (event, dialog) => {
      // The dialog supplies its own <form>, so this is a plain element and its fields are found by name.
      const root = dialog.element.querySelector(".gear-picker");
      const field = name => root.querySelector(`[name="${name}"]`);
      const body = root.querySelector("tbody");
      const trs = [...body.rows];
      const count = root.querySelector("[data-count]");
      const filter = () => {
        const text = field("search").value.trim().toLowerCase();
        const kind = field("kind").value;
        const category = field("category").value;
        let shown = 0;
        for ( const tr of trs ) {
          const show = (!text || tr.dataset.search.includes(text)) && (!kind || tr.dataset.type === kind)
            && (!category || tr.dataset.category === category);
          tr.hidden = !show;
          if ( show ) shown++;
        }
        root.querySelector(".none").hidden = shown > 0;
      };
      const tally = () => {
        const n = trs.filter(tr => tr.querySelector("input").checked).length;
        count.textContent = n ? game.i18n.format("ALIENSUN.Gear.Chosen", {n}) : "";
      };
      field("search").addEventListener("input", filter);
      field("search").addEventListener("keydown", e => { if ( e.key === "Enter" ) e.preventDefault(); });
      // The category list follows the kind: all of them, or just the ones for that kind.
      const fillCategories = () => {
        const kind = field("kind").value;
        const groups = kind ? [kind] : Object.keys(CATEGORIES);
        field("category").innerHTML = `<option value="">${t("ALIENSUN.Gear.AllCategories")}</option>`
          + groups.map(g => CATEGORIES[g].map(c => `<option value="${c}">${t(`ALIENSUN.Gear.Category.${c}`)}</option>`).join("")).join("");
      };
      fillCategories();
      field("kind").addEventListener("change", () => { fillCategories(); filter(); });
      field("category").addEventListener("change", filter);
      // A click anywhere on a row ticks it. A double click takes just that item.
      body.addEventListener("click", e => {
        const tr = e.target.closest("tr");
        if ( !tr ) return;
        const box = tr.querySelector("input");
        if ( e.target !== box ) box.checked = !box.checked;
        tr.classList.toggle("chosen", box.checked);
        tally();
      });
      // Sort by clicking a heading; again to reverse.
      const sorters = {name: tr => tr.dataset.name, mass: tr => Number(tr.cells[4].textContent) || 0, price: tr => Number(tr.dataset.price) || 0};
      let last = null, dir = 1;
      root.querySelectorAll("th[data-sort]").forEach(th => th.addEventListener("click", () => {
        dir = last === th.dataset.sort ? -dir : 1;
        last = th.dataset.sort;
        const key = sorters[last];
        trs.sort((a, b) => (key(a) > key(b) ? 1 : key(a) < key(b) ? -1 : 0) * dir).forEach(tr => body.append(tr));
      }));
      filter();
    },
    buttons: [
      {
        action: "add", label: "ALIENSUN.Skill.AddChosen", icon: "fa-solid fa-plus", default: true,
        callback: (event, button) => [...button.form.querySelectorAll("tbody tr")]
          .filter(tr => tr.querySelector("input").checked).map(tr => all[Number(tr.dataset.index)])
      },
      {action: "blank", label: "ALIENSUN.Gear.AddCustom", icon: "fa-solid fa-pen", callback: () => "blank"},
      {action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark", callback: () => false}
    ]
  });
}
