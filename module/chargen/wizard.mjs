import {rerollOnes} from "../config/settings.mjs";
import {loadCareers, loadNames, loadReference, loadSkillAliases, loadSkills} from "../data/library.mjs";
import {convertAppCharacter} from "../import/app-character.mjs";
import {ownedByCurrentUser} from "../import/ownership.mjs";
import {ATTRIBUTE_ORDER, ORIGINS, context, originLabel} from "../rules/chargen.mjs";
import {generateCharacter} from "../rules/generate.mjs";
import {CAREER_POOL, livePath} from "../rules/lifepath.mjs";
import {backgroundsOf, createNames} from "../rules/names.mjs";
import {fillFeatures} from "../rules/features.mjs";

const {DialogV2} = foundry.applications.api;
const {renderTemplate} = foundry.applications.handlebars;
const {FormDataExtended} = foundry.applications.ux;

const t = key => game.i18n.localize(key);
const f = (key, data) => game.i18n.format(key, data);

/** One die from Foundry's random number generator. */
const foundryDie = sides => Math.floor(CONFIG.Dice.randomUniform() * sides) + 1;

/** Fill an `<option>` list: the first is "random" (empty value), then each name in order. */
const optionList = names => [`<option value="">${t("ALIENSUN.Builder.Random")}</option>`, ...names.map((name, i) => `<option value="${i}">${name}</option>`)].join("");

/** When a career is chosen in a row of the start dialog, offer that career's Assignments, types and skill tables. */
function wireCareerRows(element, careers) {
  for ( const row of element.querySelectorAll(".career-pick") ) {
    const i = row.dataset.row, pick = name => row.querySelector(`[name="${name}${i}"]`);
    const update = () => {
      const career = careers[pick("career").value];
      row.querySelector(".career-details").hidden = !career;
      if ( !career ) return;
      pick("assign").innerHTML = optionList(career.assign.map(a => a.name));
      pick("sub").innerHTML = optionList((career.subs ?? []).map(x => x.name));
      row.querySelector(".sub-field").hidden = !career.subs;
      // The fourth table is open to Intellect 70+ only, which is not known until the Attributes are rolled.
      pick("col").innerHTML = optionList(career.personal.map((x, n) => n >= 3 && !/70\+/.test(x.name) ? `${x.name} (Intellect 70+)` : x.name));
    };
    pick("career").addEventListener("change", update);
    update();
  }
}

/** Ask for a name and an Origin, and how much of a life story to roll. Resolves with the answers, or false when cancelled. */
async function askStart(careers) {
  const origins = [`<option value="">${t("ALIENSUN.Chargen.RandomOrigin")}</option>`, ...Object.keys(ORIGINS).map(o => `<option value="${o}">${originLabel(o)}</option>`)].join("");
  const careerOptions = [`<option value="">${t("ALIENSUN.Chargen.NoCareer")}</option>`, `<option value="random">${t("ALIENSUN.Chargen.RandomCareer")}</option>`,
    ...CAREER_POOL.map(id => `<option value="${id}">${careers[id].name}</option>`)].join("");
  const termOptions = [`<option value="">${t("ALIENSUN.Chargen.RandomTerms")}</option>`, ...[1, 2, 3, 4, 5].map(n => `<option value="${n}">${n}</option>`)].join("");
  const rows = [0, 1, 2].map(i => `<div class="career-pick" data-row="${i}">
    <div class="field career-row"><select name="career${i}">${careerOptions}</select><select name="terms${i}">${termOptions}</select></div>
    <div class="field career-details" hidden>
      <label>${t("ALIENSUN.Builder.Assignment")}<select name="assign${i}"></select></label>
      <label class="sub-field">${t("ALIENSUN.Builder.Type")}<select name="sub${i}"></select></label>
      <label>${t("ALIENSUN.Builder.SkillTable")}<select name="col${i}"></select></label>
    </div></div>`).join("");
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
    render: (event, dialog) => wireCareerRows(dialog.element ?? event.target.element, careers),
    buttons: [
      {action: "roll", label: "ALIENSUN.Chargen.Roll", icon: "fa-solid fa-dice-d20", default: true, callback: (event, button) => {
        const form = button.form.elements;
        const plan = [0, 1, 2].map(i => ({
          id: form[`career${i}`].value, terms: Number(form[`terms${i}`].value) || 0,
          assign: form[`assign${i}`].value, sub: form[`sub${i}`].value, col: form[`col${i}`].value
        })).filter(p => p.id).map(p => ({
          id: p.id === "random" ? "" : p.id, ...(p.terms ? {terms: p.terms} : {}),
          // The choices only apply to a career picked by name; the empty answer leaves it to the dice.
          ...(p.id !== "random" && p.assign !== "" ? {assign: Number(p.assign)} : {}),
          ...(p.id !== "random" && p.sub !== "" ? {sub: Number(p.sub)} : {}),
          ...(p.id !== "random" && p.col !== "" ? {col: Number(p.col)} : {})
        }));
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

/**
 * Making a character makes an Actor, which Foundry only lets some roles do (the world permission "Create Actors",
 * Assistant GM by default). Say so plainly when this player may not, instead of failing half way.
 */
export function canMakeCharacters() {
  if ( game.user.can("ACTOR_CREATE") ) return true;
  ui.notifications.warn(game.i18n.localize("ALIENSUN.Chargen.NoPermission"), {permanent: true});
  return false;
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
    classes: ["alien-suns", "chargen-preview-dialog"],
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
 * The user's most recent character left unfinished in the step-by-step builder: still being built, with a draft to take
 * up again, and with this user named as its owner (`ownedByCurrentUser` does that for whoever makes it, so a GM does not
 * get the players' drafts). Null when there is none.
 */
export function unfinishedCharacter() {
  const owner = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
  const mine = game.actors.filter(a => a.type === "character" && a.ownership[game.user.id] === owner
    && a.getFlag("alien-suns", "building") && a.getFlag("alien-suns", "draft"));
  return mine.sort((a, b) => (b._stats.modifiedTime ?? 0) - (a._stats.modifiedTime ?? 0))[0] ?? null;
}

/** How far an unfinished character has got, in a few words. */
function progressOf(actor) {
  let draft;
  try { draft = JSON.parse(actor.getFlag("alien-suns", "draft")); } catch(error) { draft = null; }
  const careers = draft?.careers ?? [];
  const terms = careers.reduce((sum, c) => sum + (Number(c.terms) || 0), 0);
  if ( !careers.length ) return t("ALIENSUN.Chargen.ResumeStart");
  return f("ALIENSUN.Chargen.ResumeProgress", {careers: careers.length, terms});
}

/**
 * Offer to carry on with an unfinished character. Resolves "continue", "new" (go on to a new character) or null
 * (closed or cancelled). Discarding deletes the unfinished character, after asking, and then goes on as "new".
 */
async function askResume(actor) {
  const name = foundry.utils.escapeHTML(actor.name);
  const answer = await DialogV2.wait({
    window: {title: t("ALIENSUN.Chargen.ResumeTitle"), icon: "fa-solid fa-user-clock"},
    classes: ["alien-suns"],
    content: `<div class="take-hit"><p>${f("ALIENSUN.Chargen.ResumeHint", {name})}</p><p class="muted">${progressOf(actor)}</p></div>`,
    rejectClose: false,
    buttons: [
      {action: "continue", label: "ALIENSUN.Chargen.ResumeContinue", icon: "fa-solid fa-play", default: true, callback: () => "continue"},
      {action: "new", label: "ALIENSUN.Chargen.ResumeNew", icon: "fa-solid fa-user-plus", callback: () => "new"},
      {action: "discard", label: "ALIENSUN.Chargen.ResumeDiscard", icon: "fa-solid fa-trash", callback: () => "discard"},
      {action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark", callback: () => false}
    ]
  });
  if ( answer !== "discard" ) return answer;
  const sure = await DialogV2.confirm({
    window: {title: t("ALIENSUN.Chargen.ResumeDiscard"), icon: "fa-solid fa-trash"},
    content: `<p>${f("ALIENSUN.Chargen.ResumeDiscardSure", {name})}</p>`, rejectClose: false
  });
  if ( !sure ) return askResume(actor);
  await actor.delete();
  return "new";
}

/**
 * The new character wizard: pick a name and Origin, roll attributes, height, Personality Traits, home and family, and
 * (if asked) live a life story of University and careers. The character is shown for keeping or rolling again, and made
 * through the same path as an import from the app.
 */
export async function newCharacterWizard() {
  if ( !canMakeCharacters() ) return null;
  const unfinished = unfinishedCharacter();
  if ( unfinished ) {
    const answer = await askResume(unfinished);
    if ( answer === "continue" ) return (await import("./builder.mjs")).default.resume(unfinished);
    if ( !answer ) return null;
  }
  const careers = await loadCareers();
  const start = await askStart(careers);
  if ( !start ) return null;
  if ( start === "steps" ) return (await import("./builder.mjs")).default.open();
  const [skills, aliases, armor, traits, life, names, weapons, items, addictions, conditions, talents, stressors, enh] = await Promise.all([
    loadSkills(), loadSkillAliases(), ...["armor", "traits", "life"].map(loadReference), loadNames(),
    ...["weapons", "items", "addictions", "conditions", "talents", "stressors", "enh"].map(loadReference)
  ]);
  const cards = Object.values(careers).flatMap(c => c.cards || []);
  const tables = {skills, aliases, armor, traits, life, names, careers, weapons, items, addictions, conditions, cards, talents, stressors, enh};

  // With no name or Origin chosen, each roll again may bring different ones.
  let draft;
  for ( ;; ) {
    draft = generateCharacter({name: start.name, origin: start.origin, rerollOnes: rerollOnes()}, tables, foundryDie);
    if ( start.live ) {
      const ctx = {...context(tables, foundryDie), careers, talents, stressors};
      livePath(draft, ctx, {careers: start.plan, university: start.university});
    } else fillFeatures(draft, backgroundsOf(life), createNames(names, foundryDie), foundryDie);
    const answer = await askKeep(draft);
    if ( answer === "keep" ) break;
    if ( answer !== "again" ) return null;
  }

  const {actor, items: made} = convertAppCharacter(draft, skills, talents, enh);
  const created = await Actor.create(ownedByCurrentUser({...actor, items: made}));
  ui.notifications.info(f("ALIENSUN.Chargen.Made", {name: created.name}));
  created.sheet.render(true);
  return created;
}
