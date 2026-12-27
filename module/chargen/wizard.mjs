import {rerollOnes} from "../config/settings.mjs";
import {FAMILY_NAMES, GIVEN_NAMES} from "../config/names.mjs";
import {loadReference, loadSkillAliases, loadSkills} from "../data/library.mjs";
import {convertAppCharacter} from "../import/app-character.mjs";
import {ATTRIBUTE_ORDER, ORIGINS, originLabel} from "../rules/chargen.mjs";
import {generateCharacter} from "../rules/generate.mjs";

const {DialogV2} = foundry.applications.api;
const {renderTemplate} = foundry.applications.handlebars;
const {FormDataExtended} = foundry.applications.ux;

const t = key => game.i18n.localize(key);
const f = (key, data) => game.i18n.format(key, data);

/** One die from Foundry's random number generator. */
const foundryDie = sides => Math.floor(CONFIG.Dice.randomUniform() * sides) + 1;

/** A random name, for when none is typed. */
const randomName = () => `${GIVEN_NAMES[foundryDie(GIVEN_NAMES.length) - 1]} ${FAMILY_NAMES[foundryDie(FAMILY_NAMES.length) - 1]}`;

/** Ask for a name and an Origin. Resolves with `{name, origin}`, or null when cancelled. */
async function askStart() {
  const options = [`<option value="">${t("ALIENSUN.Chargen.RandomOrigin")}</option>`, ...Object.keys(ORIGINS).map(o => `<option value="${o}">${originLabel(o)}</option>`)].join("");
  return DialogV2.wait({
    window: {title: t("ALIENSUN.Chargen.Title"), icon: "fa-solid fa-user-plus"},
    classes: ["alien-suns"],
    content: `<div class="take-hit">
      <p>${t("ALIENSUN.Chargen.Hint")}</p>
      <div class="field"><label>${t("ALIENSUN.Chargen.Name")}</label><input type="text" name="name" placeholder="${t("ALIENSUN.Chargen.NamePlaceholder")}" autocomplete="off"></div>
      <div class="field"><label>${t("ALIENSUN.Chargen.Origin")}</label><select name="origin">${options}</select></div>
    </div>`,
    rejectClose: false,
    buttons: [
      {action: "roll", label: "ALIENSUN.Chargen.Roll", icon: "fa-solid fa-dice-d20", default: true, callback: (event, button) => {
        const form = button.form.elements;
        return {name: form.name.value.trim(), origin: form.origin.value};
      }},
      {action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark", callback: () => false}
    ]
  });
}

/** Show a rolled character and ask whether to keep it. Resolves "keep", "again" or null. */
async function askKeep(draft) {
  const groups = [["Physical", 0, 4], ["Mental", 4, 9], ["Social", 9, 14], ["Sensory", 14, 18]].map(([label, from, to]) => ({
    label, attributes: ATTRIBUTE_ORDER.slice(from, to).map(name => ({name, value: draft.attr[name]}))
  }));
  const content = await renderTemplate("systems/alien-suns/templates/dialog/chargen-preview.hbs", {
    name: draft.name, origin: draft.origin.type, groups, height: draft.height, traits: draft.traits,
    skills: draft.skills.map(s => `${s.n}${s.f ? ` (${s.f})` : ""} ${s.v}%`), life: draft.history[0].lines.filter(l => /^(Home|Raised|Family|Parents|Childhood|Siblings?|Sibling \d|Starting)/.test(l)),
    lines: draft.history[0].lines
  });
  return DialogV2.wait({
    window: {title: f("ALIENSUN.Chargen.Rolled", {name: draft.name}), icon: "fa-solid fa-user-plus"},
    classes: ["alien-suns"],
    position: {width: 560},
    content,
    rejectClose: false,
    buttons: [
      {action: "keep", label: "ALIENSUN.Chargen.Keep", icon: "fa-solid fa-check", default: true, callback: () => "keep"},
      {action: "again", label: "ALIENSUN.Chargen.Again", icon: "fa-solid fa-dice", callback: () => "again"},
      {action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark", callback: () => false}
    ]
  });
}

/**
 * The new character wizard, first part: pick a name and Origin, roll attributes, height and Personality Traits, and
 * make the character. Careers and the rest of the life story come in later parts.
 */
export async function newCharacterWizard() {
  const start = await askStart();
  if ( !start ) return null;
  const [skills, aliases, armor, traits, life] = await Promise.all([loadSkills(), loadSkillAliases(), loadReference("armor"), loadReference("traits"), loadReference("life")]);
  const tables = {skills, aliases, armor, traits, life};
  const name = start.name || randomName();

  // With a random Origin, each roll again may bring a different one.
  const origins = Object.keys(ORIGINS);
  let draft;
  for ( ;; ) {
    draft = generateCharacter({name, origin: start.origin || origins[foundryDie(origins.length) - 1], rerollOnes: rerollOnes()}, tables, foundryDie);
    const answer = await askKeep(draft);
    if ( answer === "keep" ) break;
    if ( answer !== "again" ) return null;
  }

  const {actor, items} = convertAppCharacter(draft, skills);
  const created = await Actor.create({...actor, items});
  ui.notifications.info(f("ALIENSUN.Chargen.Made", {name: created.name}));
  created.sheet.render(true);
  return created;
}
