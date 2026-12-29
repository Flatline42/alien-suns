import {loadReference, loadSkills} from "../data/library.mjs";
import {canMakeCharacters, newCharacterWizard} from "../chargen/wizard.mjs";
import {convertAppCharacter, looksLikeAppCharacter} from "./app-character.mjs";
import {ownedByCurrentUser} from "./ownership.mjs";

const {DialogV2} = foundry.applications.api;
const t = key => game.i18n.localize(key);
const f = (key, data) => game.i18n.format(key, data);

/** Ask for a character file from the web companion app, and make a new character from it. */
export async function importAppCharacter() {
  if ( !canMakeCharacters() ) return null;
  const file = await DialogV2.wait({
    window: {title: t("ALIENSUN.Import.Title"), icon: "fa-solid fa-file-import"},
    classes: ["alien-suns"],
    content: `<div class="take-hit"><p>${t("ALIENSUN.Import.Hint")}</p><div class="field"><input type="file" name="file" accept=".json,application/json"></div></div>`,
    rejectClose: false,
    buttons: [
      {action: "import", label: "ALIENSUN.Import.Button", icon: "fa-solid fa-file-import", default: true, callback: (event, button) => button.form.elements.file.files[0] ?? null},
      {action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark", callback: () => false}
    ]
  });
  if ( file === null ) return ui.notifications.warn(t("ALIENSUN.Import.NoFile"));
  if ( !file ) return null;

  let parsed;
  try { parsed = JSON.parse(await file.text()); } catch(error) { return ui.notifications.error(t("ALIENSUN.Import.NotJson")); }
  if ( !looksLikeAppCharacter(parsed) ) return ui.notifications.error(t("ALIENSUN.Import.NotCharacter"));

  const {actor, items, notes} = convertAppCharacter(parsed, await loadSkills(), await loadReference("talents"), await loadReference("enh"));
  try {
    // The items go in with the actor, so the actor does not get the starter skills and clothes a new one does.
    const created = await Actor.create(ownedByCurrentUser({...actor, items}));
    ui.notifications.info(f("ALIENSUN.Import.Done", {name: created.name, skills: items.filter(i => i.type === "skill").length, gear: items.filter(i => i.type !== "skill").length}));
    if ( notes.length ) ui.notifications.warn(f("ALIENSUN.Import.Left", {list: notes.join("; ")}), {permanent: true});
    created.sheet.render(true);
    return created;
  } catch(error) {
    console.error("Alien Suns | Import failed", error);
    return ui.notifications.error(f("ALIENSUN.Import.Failed", {error: error.message}));
  }
}

/** Put the "New character" wizard and "Import from app" buttons in the Actors directory. */
export function addImportButton(app, html) {
  const element = html instanceof HTMLElement ? html : html[0];
  if ( element.querySelector("[data-action='importAppCharacter']") ) return;
  const header = element.querySelector(".header-actions") ?? element.querySelector("header");
  for ( const [action, icon, label, handler] of [
    ["newCharacterWizard", "fa-user-plus", "ALIENSUN.Chargen.Button", newCharacterWizard],
    ["importAppCharacter", "fa-file-import", "ALIENSUN.Import.Button", importAppCharacter]
  ] ) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.action = action;
    button.innerHTML = `<i class="fa-solid ${icon}"></i> ${t(label)}`;
    button.addEventListener("click", handler);
    header?.append(button);
  }
}
