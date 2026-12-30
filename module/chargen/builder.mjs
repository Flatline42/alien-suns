/**
 * The step-by-step character builder, modelled on the web companion app's "one term at a time" mode.
 *
 * The rules (module/rules/steps.mjs) are plain functions that ask for one die at a time through a tape (rules/tape.mjs).
 * This window is the other half: it shows what each die is for and the table it is read against, rolls it through Foundry's
 * own dice (so the world's dice setting decides whether it is virtual or physical), puts the number on the tape and runs the
 * step again, until the step is done. Between steps the player chooses what comes next: a career, a term, mustering out.
 *
 * The character is built on an actor as it goes. The actor's sheet is locked while building; the draft (in the app's file
 * shape) is kept on the actor so an unfinished character can be taken up again.
 */
import {loadCareers, loadNames, loadReference, loadSkillAliases, loadSkills} from "../data/library.mjs";
import {convertAppCharacter} from "../import/app-character.mjs";
import {ownedByCurrentUser} from "../import/ownership.mjs";
import {postBuilderRolls, rerollOnes, setPostBuilderRolls} from "../config/settings.mjs";
import {ORIGINS, originLabel} from "../rules/chargen.mjs";
import {recruitOdds} from "../rules/career.mjs";
import {createTape, enter, back} from "../rules/tape.mjs";
import {runStep, requirement, CAREER_POOL, lifeContext} from "../rules/steps.mjs";
import {oddsFor} from "../rules/term.mjs";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const t = key => game.i18n.localize(key);
const f = (key, data) => game.i18n.format(key, data);
const copy = value => JSON.parse(JSON.stringify(value));
const FLAG = "alien-suns";

/** A die from Foundry's random number generator, for the dice nobody is asked about (names, which random career). */
const quietDie = sides => Math.floor(CONFIG.Dice.randomUniform() * sides) + 1;

/**
 * Roll dice through Foundry, so that physical dice (if the world uses them) are asked for.
 * @param {number} count
 * @param {number} sides
 * @param {object} [o]  `{min, flavor, speaker}`: the lowest face allowed (a die below it is rolled again) and the chat message to post (none if no flavor).
 * @returns {Promise<number[]>}
 */
async function rollDice(count, sides, {min = 1, flavor = "", speaker = null} = {}) {
  const roll = new Roll(`${count}d${sides}`);
  await roll.evaluate();
  const values = roll.dice[0].results.map(r => r.result);
  if ( flavor ) {
    const mode = chatMode();
    const data = await roll.toMessage({flavor, speaker}, {create: false});
    // A whispered message that carries the roll is still shown to everyone as "privately rolled some dice ???". So a
    // roll that is not for everyone goes out as a plain whispered card, which only the people it is for ever see.
    if ( mode !== "public" ) {
      data.content = await roll.render();
      delete data.rolls;
      const users = mode === "gm" ? game.users.filter(u => u.isGM || u.isSelf).map(u => u.id) : [game.user.id];
      try { game.dice3d?.showForRoll(roll, game.user, true, users, false); } catch(error) { /* No 3D dice: nothing to show. */ }
    }
    await ChatMessage.create(ChatMessage.applyMode(data, mode));
  }
  for ( let i = 0; i < values.length; i++ ) {
    while ( values[i] < min ) {
      const again = new Roll(`1d${sides}`);
      await again.evaluate();
      values[i] = again.total;
    }
  }
  return values;
}

/**
 * Who sees what the builder rolls. With "Post rolls to chat" off only the roller does. With it on, a player's rolls go to
 * everyone, and a GM's go to the GMs only, so the players never see the dice behind a character the GM is building.
 */
function chatMode() {
  // The keys of CONFIG.ChatMessage.modes: "self", "gm" and "public".
  if ( !postBuilderRolls() ) return "self";
  return game.user.isGM ? "gm" : "public";
}

/** The rows of a prompt: the dice of a group that share a label are one row (the three dice of an Attribute). */
function promptRows(need) {
  const rows = [];
  for ( const item of need.group ?? [need] ) {
    const last = rows.at(-1);
    if ( last && last.label === item.label && last.sides === item.sides ) last.count++;
    else rows.push({label: item.label, sides: item.sides, count: 1, info: item.info ?? {}});
  }
  return rows;
}

/** The rows of a roll table for display, with the ones in `hits` marked. */
const tableRows = (table, sides, hits) => table.map((r, k) => ({
  range: r[0] === r[1] ? r[0] : r[0] <= -99 ? `${r[1]} or less` : r[1] >= 99 && sides === 10 ? `${r[0]} or more` : `${r[0]}-${r[1]}`, text: r[2], hit: hits.has(k)
}));

/** Whether the rows of a prompt all read off one table (the three Personality Traits): the table is then shown once. */
const sharesTable = rows => rows.length > 1 && rows.every(r => r.info.table && r.info.table === rows[0].info.table);

/** The text a roll gives against its table, and which table row it is. */
function reading(row, values, totals) {
  const total = values.reduce((a, b) => a + b, 0);
  const mod = typeof row.info.mod === "function" ? row.info.mod(totals) : Number(row.info.mod) || 0;
  const table = row.info.table;
  if ( row.info.x3 ) return {total, shown: total * 3, hit: -1};
  if ( !table?.length ) return {total, shown: mod ? `${total} ${mod > 0 ? "+" : "-"} ${Math.abs(mod)} = ${total + mod}` : total, hit: -1};
  const low = table[0][0], high = table.at(-1)[1];
  const n = Math.max(low, Math.min(high, total + mod));
  const hit = table.findIndex(r => n >= r[0] && n <= r[1]);
  return {total, shown: mod ? `${total} ${mod > 0 ? "+" : "-"} ${Math.abs(mod)} = ${total + mod}` : total, hit, text: hit >= 0 ? table[hit][2] : ""};
}

const allLines = ch => ch.history.flatMap(h => [`${h.t}${h.age != null ? ` (${h.age})` : ""}`, ...h.lines.filter(Boolean)]);

export default class CharacterBuilder extends HandlebarsApplicationMixin(ApplicationV2) {

  /** @inheritDoc */
  static DEFAULT_OPTIONS = {
    id: "alien-suns-builder",
    classes: ["alien-suns", "builder"],
    position: {width: 820, height: 760},
    window: {title: "ALIENSUN.Builder.Title", icon: "fa-solid fa-user-plus", resizable: true},
    actions: {
      begin: CharacterBuilder.#onBegin, rollRow: CharacterBuilder.#onRollRow, enterRolls: CharacterBuilder.#onEnter,
      pick: CharacterBuilder.#onPick, rollRest: CharacterBuilder.#onRollRest, backOne: CharacterBuilder.#onBackOne, discard: CharacterBuilder.#onDiscard,
      attempt: CharacterBuilder.#onAttempt, serveTerm: CharacterBuilder.#onTerm, musterOut: CharacterBuilder.#onOut, another: CharacterBuilder.#onMove,
      goBack: CharacterBuilder.#onGoBack, rerollStart: CharacterBuilder.#onRerollStart, undoStep: CharacterBuilder.#onUndo, beginPlay: CharacterBuilder.#onPlay
    }
  };

  /** @inheritDoc */
  static PARTS = {
    body: {template: "systems/alien-suns/templates/dialog/builder.hbs"}
  };

  #tables = null;
  #actor = null;
  /** The character as it stands after the last finished step, in the app's file shape. */
  #character = null;
  /** Characters before each finished step, for Undo. */
  #undo = [];
  /** The step being rolled: `{kind, args}`, the tape of dice so far, the die it needs next and the character as far as it got. */
  #step = null;
  #tape = null;
  #need = null;
  #partial = null;
  #before = 0;
  #fresh = [];
  /** What was typed into the dice boxes of the prompt shown. */
  #typed = [];
  /** The choices on the between-steps screen: career, Assignment, type, skill table, deployment skill, Mustering Out. */
  #form = {id: "", guarantee: false, assign: "", sub: "", skill: "", col: "", take: "mix"};
  #more = false;
  #message = "";
  #start = {name: "", origin: ""};
  #busy = false;

  /** Open the builder for a new character. */
  static async open() {
    const builder = new CharacterBuilder();
    await builder.#load();
    return builder.render({force: true});
  }

  /** Take up an unfinished character again. */
  static async resume(actor) {
    const draft = actor.getFlag(FLAG, "draft");
    if ( !draft ) return ui.notifications.warn(t("ALIENSUN.Builder.NoDraft"));
    const builder = new CharacterBuilder();
    await builder.#load();
    builder.#actor = actor;
    builder.#character = JSON.parse(draft);
    return builder.render({force: true});
  }

  async #load() {
    const [skills, aliases, armor, traits, life, names, weapons, items, addictions, conditions, talents, stressors, enh, careers] = await Promise.all([
      loadSkills(), loadSkillAliases(), ...["armor", "traits", "life"].map(loadReference), loadNames(),
      ...["weapons", "items", "addictions", "conditions", "talents", "stressors", "enh"].map(loadReference), loadCareers()
    ]);
    const cards = Object.values(careers).flatMap(c => c.cards || []);
    this.#tables = {skills, aliases, armor, traits, life, names, careers, weapons, items, addictions, conditions, cards, talents, stressors, enh};
  }

  /* -------------------------------------------- */
  /*  Running a step                              */
  /* -------------------------------------------- */

  /** Start a step: a new tape, and run it to the first die it needs. */
  async #begin(kind, args) {
    this.#step = {kind, args};
    this.#tape = createTape();
    this.#message = "";
    this.#fresh = [];
    this.#before = this.#character ? this.#character.history.length : 0;
    await this.#run();
  }

  /**
   * Run the step as far as it goes. It stops at the next die it needs and the window asks for it, or, with `rest`, the dice
   * are rolled one after another (through Foundry) until the step is done.
   */
  async #run({rest = false} = {}) {
    for ( ;; ) {
      const result = runStep(this.#tape, this.#step.kind, this.#character, this.#step.args, this.#tables, {auto: quietDie});
      if ( result.done ) { await this.#finishStep(result.value); return; }
      this.#need = result.need;
      this.#partial = result.partial;
      if ( !rest ) break;
      await this.#fillNeed();
    }
    this.#typed = [];
    return this.render();
  }

  /**
   * Post a roll that has just been entered to the chat for everyone, with what it means on its table. Only when the
   * user has chosen to ("Post rolls to chat").
   * @param {object} need     The prompt the values answer.
   * @param {number[]} values  One number per die, in the order the prompt lists them.
   */
  async #postRoll(need, values) {
    if ( !postBuilderRolls() || need.info?.options ) return;
    const rows = promptRows(need);
    const list = Array.isArray(values) ? values : [values];
    let at = 0;
    const dice = rows.map(row => list.slice(at, at += row.count));
    const totals = dice.map(v => v.reduce((a, b) => a + b, 0));
    const lines = rows.map((row, i) => {
      const read = reading(row, dice[i], totals);
      return {label: row.label, sides: row.sides, dice: dice[i].join(", "), result: read.shown, text: read.text ?? ""};
    });
    const heading = need.group ? need.group[0].info?.heading || need.group[0].label : need.label;
    const content = await renderTemplate("systems/alien-suns/templates/chat/builder-roll-card.hbs", {
      actorName: this.#character?.name || this.#actor?.name || "", heading, lines
    });
    await ChatMessage.create(ChatMessage.applyMode({speaker: ChatMessage.getSpeaker({actor: this.#actor}), content}, chatMode()));
  }

  /** Roll whatever the step is asking for, through Foundry, and put it on the tape. */
  async #fillNeed() {
    const need = this.#need;
    if ( need.info?.options ) {
      enter(this.#tape, need, quietDie(need.sides));
      return;
    }
    const items = need.group ?? [need];
    const values = [];
    for ( const item of items ) values.push((await rollDice(1, item.sides, {min: item.info?.min ?? 1}))[0]);
    await this.#postRoll(need, need.group ? values : values[0]);
    enter(this.#tape, need, need.group ? values : values[0]);
  }

  /** The step is done: the character is what it made. */
  async #finishStep({ch, msg, play}) {
    if ( this.#character ) this.#undo.push(copy(this.#character));
    this.#character = ch;
    this.#message = msg ?? "";
    this.#step = this.#need = this.#tape = this.#partial = null;
    this.#fresh = [];
    this.#typed = [];
    await this.#sync();
    if ( play ) return this.#finish();
    return this.render();
  }

  /** Put the character on the actor (making the actor the first time) and keep the draft on it to resume from. */
  async #sync() {
    const {actor: data, items} = convertAppCharacter(copy(this.#character), this.#tables.skills, this.#tables.talents, this.#tables.enh);
    const flags = {[FLAG]: {building: true, draft: JSON.stringify(this.#character)}};
    if ( !this.#actor ) {
      this.#actor = await Actor.create(ownedByCurrentUser({...data, flags: {...(data.flags ?? {}), ...flags}, items}));
      return;
    }
    await this.#actor.update({name: data.name, system: data.system, flags});
    const old = this.#actor.items.map(i => i.id);
    if ( old.length ) await this.#actor.deleteEmbeddedDocuments("Item", old);
    if ( items.length ) await this.#actor.createEmbeddedDocuments("Item", items);
  }

  /** Building is over: unlock the sheet and open it. */
  async #finish() {
    await this.#actor.update({[`flags.${FLAG}.building`]: false, [`flags.${FLAG}.-=draft`]: null});
    ui.notifications.info(f("ALIENSUN.Chargen.Made", {name: this.#actor.name}));
    this.#actor.sheet.render(true);
    return this.close();
  }

  /* -------------------------------------------- */
  /*  What the window shows                       */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = {message: this.#message, busy: this.#busy, postRolls: postBuilderRolls()};
    if ( this.#need ) return {...context, ...this.#promptContext()};
    if ( !this.#character ) return {...context, mode: "start", origins: this.#originOptions(), start: this.#start};
    return {...context, ...this.#careerContext()};
  }

  #originOptions() {
    return [{value: "", label: t("ALIENSUN.Chargen.RandomOrigin")}, ...Object.keys(ORIGINS).map(o => ({value: o, label: originLabel(o)}))]
      .map(o => ({...o, selected: o.value === this.#start.origin}));
  }

  /** The prompt for the die (or the dice that belong together) the step is waiting for. */
  #promptContext() {
    const need = this.#need;
    const info = need.info ?? {};
    const context = {mode: "prompt", heading: need.group ? need.group[0].info?.heading || need.group[0].label : need.label || t("ALIENSUN.Builder.ChooseOne"), canBack: this.#tape.rolls.some(r => !r.auto)};
    if ( info.options ) {
      context.options = info.options.map((label, index) => ({label, index}));
      context.choice = true;
    } else {
      const rows = promptRows(need);
      this.#typed = rows.map((row, i) => this.#typed[i] ?? Array(row.count).fill(""));
      const totals = rows.map((row, i) => this.#typed[i].every(v => v !== "") ? this.#typed[i].reduce((a, b) => a + Number(b), 0) : 0);
      const reads = rows.map((row, i) => this.#typed[i].every(v => v !== "" && Number.isFinite(Number(v))) ? reading(row, this.#typed[i].map(Number), totals) : null);
      const shared = sharesTable(rows);
      context.rows = rows.map((row, i) => {
        const read = reads[i];
        return {
          index: i, label: row.label, sides: row.sides, icon: `fa-dice-d${row.sides === 100 ? 10 : row.sides}`, range: row.info.min ? `${row.info.min}-${row.sides}` : `1-${row.sides}`,
          title: f("ALIENSUN.Builder.RollTitle", {count: row.count, sides: row.sides}),
          dice: this.#typed[i].map((value, j) => ({j, value})), result: read && read.shown, text: read && read.text,
          table: !shared && row.info.table ? tableRows(row.info.table, row.sides, new Set(read ? [read.hit] : [])) : null
        };
      });
      // Rows that read off the same table share one, with every roll's row marked.
      if ( shared ) context.sharedTable = tableRows(rows[0].info.table, rows[0].sides, new Set(reads.filter(Boolean).map(r => r.hit)));
    }
    context.banner = this.#banner();
    // What the rolls so far have done to the character, with the newest lines marked.
    const entries = (this.#partial?.history ?? []).slice(this.#before);
    context.so_far = entries.map(e => ({title: `${e.t}${e.age != null ? ` (${e.age})` : ""}`, lines: e.lines.filter(Boolean).map(text => ({text, fresh: this.#fresh.includes(text)}))}));
    return context;
  }

  /** Which career the step in hand is about, shown at the top of its prompts: `{what, career, detail}`. */
  #banner() {
    const {kind, args} = this.#step ?? {}, tables = this.#tables, ch = this.#character;
    if ( kind === "new" ) return null;
    const careers = tables.careers;
    if ( kind === "enter" || kind === "move" ) {
      const next = kind === "move" ? args.next : args;
      const career = careers[next.id];
      const detail = [career.assign[next.assign]?.name, career.subs?.[next.sub]?.name].filter(Boolean).join(", ");
      return {what: t(kind === "move" ? "ALIENSUN.Builder.Moving" : "ALIENSUN.Builder.Attempting"), career: career.name, detail};
    }
    const here = ch?.career;
    if ( !here ) return null;
    const what = kind === "out" ? "ALIENSUN.Builder.LeavingNow" : "ALIENSUN.Builder.ServingNow";
    return {what: t(what), career: here.name, detail: [here.assign, here.sub?.name ?? here.sub].filter(Boolean).join(", ")};
  }

  /** The skills a Contract Deployment can use, each with the Target Number it would give, and which one "best" picks. */
  #deploymentSkills(assignment) {
    const ch = this.#character;
    const resolver = lifeContext(this.#tables, () => 1);
    const skills = assignment.skills.filter(Boolean).map(name => ({name, odds: oddsFor(ch, resolver, name)})).filter(x => x.odds);
    const best = skills.reduce((top, x) => !top || x.odds.tn > top.odds.tn ? x : top, null);
    return {
      best,
      list: [
        {value: "", label: best ? f("ALIENSUN.Builder.BestSkillIs", {skill: best.name, tn: best.odds.tn}) : t("ALIENSUN.Builder.BestSkill"), selected: this.#form.skill === ""},
        ...skills.map(x => ({value: x.name, label: `${x.name}: ${x.odds.tn}%`, selected: this.#form.skill === x.name}))
      ]
    };
  }

  /** The screen between steps: which career, then what to do about it. */
  #careerContext() {
    const ch = this.#character, tables = this.#tables, career = ch.career;
    const context = {mode: "career", name: ch.name, age: ch.age, history: ch.history.map(h => ({title: `${h.t}${h.age != null ? ` (${h.age})` : ""}`, rank: h.rank, story: h.story, lines: h.lines.filter(Boolean)})).reverse()};
    context.canUndo = this.#undo.length > 0;
    context.fresh = !ch.careers.length && !career;
    if ( career ) {
      const data = tables.careers[career.id];
      const rank = data.ranks[career.ladder]?.rows[career.rank - 1];
      const university = career.id === "university", streets = career.id === "streets";
      const halted = university && (career.stopped || (career.stage || 0) >= 5);
      const assignment = data.assign.find(a => a.name === career.assign) ?? data.assign[0];
      const columns = data.personal.filter((p, i) => i < 3 || ch.attr.Intellect >= 70);
      Object.assign(context, {
        inCareer: true, careerName: career.name, assign: career.assign, sub: career.sub?.name ?? career.sub, terms: career.terms, merits: career.merits, demerits: career.demerits,
        rank: university ? "" : `Rank ${career.rank}${rank ? `, ${rank.title}` : ""}`, university, streets, halted,
        first: !career.terms, termLabel: university ? t("ALIENSUN.Builder.Study") : career.terms ? f("ALIENSUN.Builder.Continue", {career: career.name}) : t("ALIENSUN.Builder.FirstTerm"),
        showSkill: !data.oldStyle && !university, showColumn: career.terms && !university,
        showTake: career.terms && !university && !streets,
        skills: this.#deploymentSkills(assignment).list,
        columns: [{value: "", label: t("ALIENSUN.Builder.RandomTable")}, ...columns.map((c, i) => ({value: String(i), label: c.name, selected: this.#form.col === String(i)}))],
        takes: ["mix", "material", "cash"].map(value => ({value, label: t(`ALIENSUN.Builder.Take_${value}`), selected: this.#form.take === value})),
        moving: this.#more, canLeave: !streets, served: career.terms > 0, outLabel: university ? t("ALIENSUN.Builder.Graduate") : t("ALIENSUN.Builder.MusterOut")
      });
      if ( this.#more ) Object.assign(context, this.#chooserContext());
    } else {
      const over = ch.careers.length && !this.#more;
      context.over = over;
      context.past = ch.careers.filter(c => c.id !== "university").length > 0;
      if ( !over ) Object.assign(context, this.#chooserContext());
      else context.again = context.past ? t("ALIENSUN.Builder.AnotherCareer") : t("ALIENSUN.Builder.StartCareer");
    }
    return context;
  }

  /** The form for choosing a career, with the Recruitment Target. */
  #chooserContext() {
    const ch = this.#character, tables = this.#tables, form = this.#form;
    const ids = [...CAREER_POOL, "university", "streets"].filter(id => id !== ch.career?.id);
    const data = tables.careers[form.id];
    const why = form.id ? requirement(ch, form.id) : "";
    let target = "";
    if ( data && !why && data.id !== "university" ) {
      const assign = data.assign[form.assign === "" ? 0 : Number(form.assign)];
      const sub = data.subs && data.subs[form.sub === "" ? 0 : Number(form.sub)];
      const odds = recruitOdds(ch, data, {assign, sub});
      const varies = form.assign === "" || (data.subs && form.sub === "");
      target = odds.length ? `${t("ALIENSUN.Builder.RecruitTarget")}: ${odds.map(x => `${x.a} ${x.tn}`).join(" / ")}${varies ? ` (${t("ALIENSUN.Builder.Varies")})` : ""}` : t("ALIENSUN.Builder.NoRecruit");
    }
    return {
      chooser: true, why, target, guarantee: form.guarantee,
      // The flavor text for the career being looked at: its introduction, and the chosen Assignment and type.
      intro: data?.intro ?? [],
      about: [data?.assign[form.assign === "" ? -1 : Number(form.assign)], data?.subs?.[form.sub === "" ? -1 : Number(form.sub)]]
        .filter(Boolean).map(x => ({name: x.name, text: x.desc ?? x.description ?? "", effect: x.effect ?? ""})).filter(x => x.text),
      careers: [{value: "", label: t("ALIENSUN.Builder.RandomCareer")}, ...ids.map(id => ({value: id, label: tables.careers[id].name, selected: form.id === id}))],
      assigns: data ? [{value: "", label: t("ALIENSUN.Builder.Random")}, ...data.assign.map((a, i) => ({value: String(i), label: a.name, selected: form.assign === String(i)}))] : null,
      subs: data?.subs ? [{value: "", label: t("ALIENSUN.Builder.Random")}, ...data.subs.map((s, i) => ({value: String(i), label: s.name, selected: form.sub === String(i)}))] : null,
      canGoBack: this.#more
    };
  }

  /** @inheritDoc */
  _onRender(context, options) {
    // Choosing a career changes what is asked next (its Assignments and types).
    for ( const name of ["id", "assign", "sub"] ) {
      this.element.querySelector(`[name="${name}"]`)?.addEventListener("change", async () => { this.#readForm(); if ( name === "id" ) this.#form.assign = this.#form.sub = ""; await this.render(); });
    }
    // "Post rolls to chat" is remembered for this user.
    const post = this.element.querySelector('input[name="postRolls"]');
    post?.addEventListener("change", () => setPostBuilderRolls(post.checked));
    // Enter in a dice box sends the rolls.
    for ( const input of this.element.querySelectorAll("input.die") ) {
      input.addEventListener("keydown", event => { if ( event.key === "Enter" ) { event.preventDefault(); this.#enterTyped(); } });
      input.addEventListener("input", () => { this.#readTyped(); this.#refreshReadings(); });
    }
  }

  /** @inheritDoc */
  async close(options) {
    this.#syncOnClose();
    return super.close(options);
  }

  #syncOnClose() { /* The actor already holds the draft; nothing more to save. */ }

  /* -------------------------------------------- */
  /*  Reading the window                          */
  /* -------------------------------------------- */

  #readForm() {
    const el = this.element;
    const get = name => el.querySelector(`[name="${name}"]`);
    for ( const name of ["id", "assign", "sub", "skill", "col", "take"] ) if ( get(name) ) this.#form[name] = get(name).value;
    if ( get("guarantee") ) this.#form.guarantee = get("guarantee").checked;
    if ( get("name") ) this.#start.name = get("name").value.trim();
    if ( get("origin") ) this.#start.origin = get("origin").value;
  }

  #readTyped() {
    this.#typed = promptRows(this.#need).map((row, i) => Array.from({length: row.count}, (_, j) => this.element.querySelector(`input[data-row="${i}"][data-die="${j}"]`)?.value.trim() ?? ""));
  }

  /** Re-draw only the readings (the sum and the highlighted table row) while typing, so the boxes keep the focus. */
  #refreshReadings() {
    const rows = promptRows(this.#need);
    const totals = rows.map((row, i) => this.#typed[i].every(v => v !== "") ? this.#typed[i].reduce((a, b) => a + Number(b), 0) : 0);
    const hits = new Set();
    rows.forEach((row, i) => {
      const box = this.element.querySelector(`[data-reading="${i}"]`);
      const filled = this.#typed[i].every(v => /^\d+$/.test(v));
      const read = filled ? reading(row, this.#typed[i].map(Number), totals) : null;
      if ( read ) hits.add(read.hit);
      if ( box ) box.textContent = read ? `${read.shown}${read.text ? `: ${read.text}` : ""}` : "";
      this.element.querySelectorAll(`[data-table="${i}"] tr`).forEach((tr, k) => tr.classList.toggle("hit", !!read && read.hit === k));
    });
    this.element.querySelectorAll(`[data-table="shared"] tr`).forEach((tr, k) => tr.classList.toggle("hit", hits.has(k)));
  }

  /** The numbers typed (or rolled) for every row, or null with a note when one is missing or out of range. */
  #validTyped() {
    this.#readTyped();
    const rows = promptRows(this.#need), values = [];
    for ( const [i, row] of rows.entries() ) {
      const low = row.info.min ?? 1;
      for ( let j = 0; j < row.count; j++ ) {
        let text = this.#typed[i][j];
        if ( !/^\d+$/.test(text) ) { ui.notifications.warn(t("ALIENSUN.Builder.EnterEvery")); return null; }
        let n = Number(text);
        if ( n === 0 && (row.sides === 10 || row.sides === 100) ) n = row.sides;
        if ( n < low || n > row.sides ) { ui.notifications.warn(f("ALIENSUN.Builder.Range", {low, high: row.sides})); return null; }
        values.push(n);
      }
    }
    return values;
  }

  async #enterTyped() {
    const values = this.#validTyped();
    if ( !values ) return;
    this.#before = (this.#partial?.history ?? []).length ? this.#before : this.#before;
    const lines = new Set((this.#partial?.history ?? []).slice(this.#before).flatMap(e => e.lines));
    await this.#postRoll(this.#need, this.#need.group ? values : values[0]);
    enter(this.#tape, this.#need, this.#need.group ? values : values[0]);
    await this.#run();
    // Mark the lines that the roll just entered added.
    const now = (this.#partial?.history ?? []).slice(this.#before).flatMap(e => e.lines.filter(Boolean));
    this.#fresh = now.filter(line => !lines.has(line));
    await this.render();
  }

  /* -------------------------------------------- */
  /*  Actions                                     */
  /* -------------------------------------------- */

  /** Run something that takes a while (dice, a step) with the buttons off. */
  async #working(task) {
    if ( this.#busy ) return;
    this.#busy = true;
    try { await task(); } finally { this.#busy = false; await this.render(); }
  }

  static async #onBegin() {
    this.#readForm();
    // "Random" means exactly that: the Origin is picked here, not put to the player as a choice.
    const origins = Object.keys(ORIGINS);
    const origin = this.#start.origin || origins[quietDie(origins.length) - 1];
    return this.#working(() => this.#begin("new", {name: this.#start.name, origin, rerollOnes: rerollOnes()}));
  }

  /** Roll one row of dice through Foundry and put the numbers in its boxes. */
  static async #onRollRow(event, target) {
    return this.#working(async () => {
      this.#readTyped();
      const i = Number(target.dataset.row), row = promptRows(this.#need)[i];
      const values = await rollDice(row.count, row.sides, {min: row.info.min ?? 1, flavor: row.label, speaker: ChatMessage.getSpeaker({actor: this.#actor})});
      this.#typed[i] = values.map(String);
    });
  }

  static async #onEnter() { return this.#working(() => this.#enterTyped()); }

  /** Choose one of the options of a choice. */
  static async #onPick(event, target) {
    return this.#working(async () => {
      enter(this.#tape, this.#need, Number(target.dataset.index) + 1);
      await this.#run();
    });
  }

  /** Roll all the rest of this step through Foundry. */
  static async #onRollRest() {
    return this.#working(async () => {
      this.#readTyped();
      await this.#run({rest: true});
    });
  }

  static async #onBackOne() {
    return this.#working(async () => {
      back(this.#tape);
      await this.#run();
    });
  }

  /** Throw the step's rolls away; the character is as it was before it. */
  static async #onDiscard() {
    this.#step = this.#need = this.#tape = this.#partial = null;
    this.#typed = [];
    return this.render();
  }

  static async #onAttempt() {
    this.#readForm();
    const ch = this.#character, form = this.#form;
    let id = form.id;
    if ( !id ) {
      const open = CAREER_POOL.filter(x => !requirement(ch, x) && !(ch.career && ch.career.id === x));
      id = open[Math.floor(CONFIG.Dice.randomUniform() * open.length)];
    }
    const why = requirement(ch, id);
    if ( why && !form.guarantee ) return ui.notifications.warn(why);
    const args = {id, guarantee: form.guarantee, ...(form.assign !== "" ? {assign: Number(form.assign)} : {}), ...(form.sub !== "" ? {sub: Number(form.sub)} : {})};
    this.#more = false;
    return this.#working(() => this.#begin("enter", args));
  }

  static async #onTerm() {
    this.#readForm();
    const form = this.#form;
    return this.#working(() => this.#begin("term", {skill: form.skill || undefined, col: form.col === "" ? undefined : Number(form.col), take: form.take === "mix" ? undefined : form.take}));
  }

  static async #onOut() {
    this.#readForm();
    return this.#working(() => this.#begin("out", {take: this.#form.take === "mix" ? undefined : this.#form.take}));
  }

  /** Leave the career and attempt another (or, first, show the form for choosing one). */
  static async #onMove() {
    this.#readForm();
    if ( !this.#more ) { this.#more = true; return this.render(); }
    const ch = this.#character, form = this.#form;
    let id = form.id;
    if ( !id ) {
      const open = CAREER_POOL.filter(x => !requirement(ch, x) && !(ch.career && ch.career.id === x));
      id = open[Math.floor(CONFIG.Dice.randomUniform() * open.length)];
    }
    const why = requirement(ch, id);
    if ( why && !form.guarantee ) return ui.notifications.warn(why);
    const next = {id, guarantee: form.guarantee, ...(form.assign !== "" ? {assign: Number(form.assign)} : {}), ...(form.sub !== "" ? {sub: Number(form.sub)} : {})};
    this.#more = false;
    return this.#working(() => this.#begin("move", {take: form.take === "mix" ? undefined : form.take, next}));
  }

  static async #onGoBack() { this.#more = false; return this.render(); }

  /** Start again with a new roll for Attributes and origins (before any career): the actor made for this one is removed. */
  static async #onRerollStart() {
    if ( this.#actor ) await this.#actor.delete();
    this.#actor = null;
    this.#character = null;
    this.#undo = [];
    return this.render();
  }

  static async #onUndo() {
    if ( !this.#undo.length ) return;
    this.#character = this.#undo.pop();
    this.#more = false;
    this.#message = "";
    await this.#sync();
    return this.render();
  }

  static async #onPlay() {
    this.#readForm();
    return this.#working(() => this.#finish());
  }
}
