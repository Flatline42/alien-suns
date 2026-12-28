import {rerollOnes} from "../config/settings.mjs";
import {loadCareers, loadNames, loadReference, loadSkillAliases, loadSkills} from "../data/library.mjs";
import {convertAppCharacter} from "../import/app-character.mjs";
import {ATTRIBUTE_ORDER, ORIGINS, context, originLabel} from "../rules/chargen.mjs";
import {generateCharacter} from "../rules/generate.mjs";
import {CAREER_POOL, livePath} from "../rules/lifepath.mjs";

const {DialogV2} = foundry.applications.api;
const {renderTemplate} = foundry.applications.handlebars;
const {FormDataExtended} = foundry.applications.ux;

const t = key => game.i18n.localize(key);
const f = (key, data) => game.i18n.format(key, data);

/** One die from Foundry's random number generator. */
const foundryDie = sides => Math.floor(CONFIG.Dice.randomUniform() * sides) + 1;

/** Ask for a name and an Origin, and how much of a life story to roll. Resolves with the answers, or false when cancelled. */
async function askStart(careers) {
  const origins = [`<option value="">${t("ALIENSUN.Chargen.RandomOrigin")}</option>`, ...Object.keys(ORIGINS).map(o => `<option value="${o}">${originLabel(o)}</option>`)].join("");
  const careerOptions = [`<option value="">${t("ALIENSUN.Chargen.NoCareer")}</option>`, `<option value="random">${t("ALIENSUN.Chargen.RandomCareer")}</option>`,
    ...CAREER_POOL.map(id => `<option value="${id}">${careers[id].name}</option>`)].join("");
  const termOptions = [`<option value="">${t("ALIENSUN.Chargen.RandomTerms")}</option>`, ...[1, 2, 3, 4, 5].map(n => `<option value="${n}">${n}</option>`)].join("");
  const rows = [0, 1, 2].map(i => `<div class="field career-row"><select name="career${i}">${careerOptions}</select><select name="terms${i}">${termOptions}</select></div>`).join("");
  return DialogV2.wait({
    window: {title: t("ALIENSUN.Chargen.Title"), icon: "fa-solid fa-user-plus"},
    classes: ["alien-suns"],
    content: `<div class="take-hit">
      <p>${t("ALIENSUN.Chargen.Hint")}</p>
      <div class="field"><label>${t("ALIENSUN.Chargen.Name")}</label><input type="text" name="name" placeholder="${t("ALIENSUN.Chargen.NamePlaceholder")}" autocomplete="off"></div>
      <div class="field"><label>${t("ALIENSUN.Chargen.Origin")}</label><select name="origin">${origins}</select></div>
      <div class="field"><label>${t("ALIENSUN.Chargen.Story")}</label>
        <select name="story"><option value="live">${t("ALIENSUN.Chargen.StoryLive")}</option><option value="">${t("ALIENSUN.Chargen.StoryNone")}</option></select></div>
      <div class="field"><label>${t("ALIENSUN.Chargen.University")}</label>
        <select name="university"><option value="">${t("ALIENSUN.Chargen.UniversityRoll")}</option><option value="yes">${t("ALIENSUN.Chargen.UniversityYes")}</option><option value="no">${t("ALIENSUN.Chargen.UniversityNo")}</option></select></div>
      <p class="muted">${t("ALIENSUN.Chargen.CareersHint")}</p>
      ${rows}
    </div>`,
    rejectClose: false,
    buttons: [
      {action: "roll", label: "ALIENSUN.Chargen.Roll", icon: "fa-solid fa-dice-d20", default: true, callback: (event, button) => {
        const form = button.form.elements;
        const plan = [0, 1, 2].map(i => ({id: form[`career${i}`].value, terms: Number(form[`terms${i}`].value) || 0})).filter(p => p.id)
          .map(p => ({id: p.id === "random" ? "" : p.id, ...(p.terms ? {terms: p.terms} : {})}));
        return {
          name: form.name.value.trim(), origin: form.origin.value, live: form.story.value === "live", plan,
          university: form.university.value === "yes" ? true : form.university.value === "no" ? false : undefined
        };
      }},
      {action: "steps", label: "ALIENSUN.Chargen.Step", icon: "fa-solid fa-shoe-prints", callback: () => "steps"},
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
    skills: draft.skills.map(s => `${s.n}${s.f ? ` (${s.f})` : ""} ${s.v}%`), life: draft.history[0].lines.filter(l => /^(Home|Raised|Family|Parents|Childhood|Siblings?|Sibling \d|Starting|Bond:)/.test(l)),
    lines: draft.history[0].lines,
    careers: draft.careers.map(c => `${c.name}${c.assign ? `, ${c.assign}` : ""}: ${c.terms} term${c.terms === 1 ? "" : "s"}${c.title ? `, ${c.title}` : ""}${c.left ? ` (${c.left})` : ""}`),
    story: draft.history.slice(1).map(h => ({t: h.t, age: h.age, story: h.story, lines: h.lines.filter(Boolean)}))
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
      {action: "steps", label: "ALIENSUN.Chargen.Step", icon: "fa-solid fa-shoe-prints", callback: () => "steps"},
      {action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark", callback: () => false}
    ]
  });
}

/**
 * The new character wizard: pick a name and Origin, roll attributes, height, Personality Traits, home and family, and
 * (if asked) live a life story of University and careers. The character is shown for keeping or rolling again, and made
 * through the same path as an import from the app.
 */
export async function newCharacterWizard() {
  const careers = await loadCareers();
  const start = await askStart(careers);
  if ( !start ) return null;
  if ( start === "steps" ) return (await import("./builder.mjs")).default.open();
  const [skills, aliases, armor, traits, life, names, weapons, items, addictions, conditions, talents, stressors] = await Promise.all([
    loadSkills(), loadSkillAliases(), ...["armor", "traits", "life"].map(loadReference), loadNames(),
    ...["weapons", "items", "addictions", "conditions", "talents", "stressors"].map(loadReference)
  ]);
  const cards = Object.values(careers).flatMap(c => c.cards || []);
  const tables = {skills, aliases, armor, traits, life, names, careers, weapons, items, addictions, conditions, cards, talents, stressors};

  // With no name or Origin chosen, each roll again may bring different ones.
  let draft;
  for ( ;; ) {
    draft = generateCharacter({name: start.name, origin: start.origin, rerollOnes: rerollOnes()}, tables, foundryDie);
    if ( start.live ) {
      const ctx = {...context(tables, foundryDie), careers, talents, stressors};
      livePath(draft, ctx, {careers: start.plan, university: start.university});
    }
    const answer = await askKeep(draft);
    if ( answer === "keep" ) break;
    if ( answer !== "again" ) return null;
  }

  const {actor, items: made} = convertAppCharacter(draft, skills);
  const created = await Actor.create({...actor, items: made});
  ui.notifications.info(f("ALIENSUN.Chargen.Made", {name: created.name}));
  created.sheet.render(true);
  return created;
}
