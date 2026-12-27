import {ATTRIBUTES} from "../config/rules.mjs";
import {entryAttributes, loadSkills} from "../data/library.mjs";

const {DialogV2} = foundry.applications.api;
const esc = foundry.utils.escapeHTML;
const t = key => game.i18n.localize(key);

/**
 * Let the player choose skills from the skill list to add to a character: a searchable, sortable table.
 * @param {object} options
 * @param {Set<string>} [options.owned]    Names of skills the character already has; they are left out.
 * @param {string} [options.group]         An attribute group (physical, mental, social, awareness) to start filtered to.
 * @returns {Promise<object[]|"blank"|null>}  The chosen list entries, "blank" for a custom skill, or null if cancelled.
 */
export async function pickSkills({owned = new Set(), group = ""} = {}) {
  const list = (await loadSkills()).filter(s => !owned.has(s.n));
  const categories = [...new Set(list.map(s => s.c))].sort();
  const inGroup = s => !group || entryAttributes(s).some(k => ATTRIBUTES[k].group === group);

  const rows = list.map((s, i) => {
    const attrs = entryAttributes(s).map(k => ATTRIBUTES[k].abbr);
    const attributes = attrs.length > 4 ? t("ALIENSUN.Skill.AnyAttribute") : attrs.join(" / ");
    return `<tr data-index="${i}" data-category="${esc(s.c)}" data-group="${inGroup(s) ? 1 : 0}" data-name="${esc(s.n.toLowerCase())}"
        data-search="${esc(`${s.n} ${s.c} ${s.d ?? ""}`.toLowerCase())}" title="${esc(s.d ?? "")}">
      <td class="pick"><input type="checkbox" tabindex="-1"></td>
      <td class="name">${esc(s.n)}</td><td>${esc(s.c)}</td><td>${esc(attributes)}</td>
    </tr>`;
  }).join("");

  const content = `<div class="picker skill-picker">
    <div class="filters">
      <input type="search" name="search" placeholder="${t("ALIENSUN.Skill.Search")}" autocomplete="off" autofocus>
      <select name="category"><option value="">${t("ALIENSUN.Skill.AllCategories")}</option>${categories.map(c => `<option>${esc(c)}</option>`).join("")}</select>
    </div>
    ${group ? `<label class="only-group"><input type="checkbox" name="onlyGroup" checked> ${game.i18n.format("ALIENSUN.Skill.OnlyGroup", {group: t(`ALIENSUN.Group.${group}`)})}</label>` : ""}
    <div class="table-wrap">
      <table>
        <thead><tr><th></th><th data-sort="name">${t("ALIENSUN.Skill.Name")}</th><th>${t("ALIENSUN.Skill.Category")}</th><th>${t("ALIENSUN.Skill.Attribute")}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="none" hidden>${t("ALIENSUN.Gear.NoMatch")}</p>
    </div>
    <p class="hint"><span data-count></span> ${t("ALIENSUN.Skill.PickHint")}</p>
  </div>`;

  return DialogV2.wait({
    window: {title: t("ALIENSUN.Skill.Add"), icon: "fa-solid fa-plus"},
    classes: ["alien-suns", "picker-dialog"],
    position: {width: 760, height: "auto"},
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const root = dialog.element.querySelector(".skill-picker");
      const field = name => root.querySelector(`[name="${name}"]`);
      const body = root.querySelector("tbody");
      const trs = [...body.rows];
      const count = root.querySelector("[data-count]");
      const filter = () => {
        const text = field("search").value.trim().toLowerCase();
        const category = field("category").value;
        const onlyGroup = field("onlyGroup")?.checked;
        let shown = 0;
        for ( const tr of trs ) {
          const show = (!text || tr.dataset.search.includes(text)) && (!category || tr.dataset.category === category)
            && (!onlyGroup || tr.dataset.group === "1");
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
      field("category").addEventListener("change", filter);
      field("onlyGroup")?.addEventListener("change", filter);
      body.addEventListener("click", e => {
        const tr = e.target.closest("tr");
        if ( !tr ) return;
        const box = tr.querySelector("input");
        if ( e.target !== box ) box.checked = !box.checked;
        tr.classList.toggle("chosen", box.checked);
        tally();
      });
      let dir = 1;
      root.querySelector("th[data-sort]").addEventListener("click", () => {
        dir = -dir;
        trs.sort((a, b) => (a.dataset.name > b.dataset.name ? 1 : -1) * dir).forEach(tr => body.append(tr));
      });
      filter();
    },
    buttons: [
      {
        action: "add", label: "ALIENSUN.Skill.AddChosen", icon: "fa-solid fa-plus", default: true,
        callback: (event, button) => [...button.form.querySelectorAll("tbody tr")]
          .filter(tr => tr.querySelector("input").checked).map(tr => list[Number(tr.dataset.index)])
      },
      {action: "blank", label: "ALIENSUN.Skill.AddCustom", icon: "fa-solid fa-pen", callback: () => "blank"},
      {action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark", callback: () => false}
    ]
  });
}
