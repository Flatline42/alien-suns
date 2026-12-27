/**
 * The three careers that are not a plain run of terms: University (years of study ending in an examination),
 * Incarceration (a sentence served in stretches, with parole) and The Streets (no way out but a Stroke of Luck), and the
 * step between terms that sends a fired character out of a career and a convicted one to prison. A port of the app's
 * `study`, `admit`, `jail`, `stretch`, `gettingOut` and `after`.
 *
 * A character is in the app's file shape; `ctx` is `context()` from chargen.mjs plus `careers`, `talents`, `stressors`.
 */
import {applyEffect, rollText} from "./effects.mjs";
import {gainSkill} from "./chargen.mjs";
import {careerContext, harden, giveTalent, dm} from "./career.mjs";
import {rankBonus} from "./benefits.mjs";
import {createGear} from "./starting-gear.mjs";
import {applyResult, tableSkill, oddsFor, learn} from "./term.mjs";
import {advance, years, closeTerm} from "./term-end.mjs";
import {lifeEvent, alive} from "./life-events.mjs";
import {musterOut} from "./muster.mjs";
import {rollTogether, tableOfList, tableOfNamed} from "./prompts.mjs";
import {successTable} from "./term-end.mjs";

const rowFor = (rows, roll) => rows.find(r => roll >= r.lo && roll <= r.hi) ?? rows.at(-1);
const thousands = n => n.toLocaleString("en-US");
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const skillName = s => `${s.n}${s.f ? ` (${s.f})` : ""}`;

/** The career context for the character's current career, with where in it they are. */
function contextFor(ch, ctx, where) {
  const gear = ctx.gear ?? createGear({weapons: ctx.weapons, armor: ctx.armor, items: ctx.items, cards: ctx.cards}, ctx.d);
  const here = careerContext(ch, ch.career, {...ctx, gear});
  here.where = where;
  return here;
}

/** Funding for the first year of University, by the Social Background-modified roll (0-15). */
const FUNDING = ["Merit Scholarship", "Free ride", "Public subsidy", "Public subsidy", "Corporate Sponsorship", "Corporate Sponsorship", "Corporate Sponsorship", "Corporate Sponsorship", "Heavy Debt", "Heavy Debt", "Modest Debt", "Modest Debt", "Family funded, with strings", "Family funded, with strings", "Family funded", "Family funded"];
const HANDHELD_QUALITY = ["Ad-Hoc", "Inferior", "Inferior", "Knock-off", "Knock-off", "Cheap", "Cheap", "Standard", "Standard", "Standard", "Standard", "Reliable", "Reliable", "High-End", "Elite", "Hi-Tech"];
const HANDHELD_CONDITION = ["Broken", "Damaged", "Damaged", "Malfunctioning", "Malfunctioning", "Shabby", "Shabby", "Worn", "Worn", "Worn", "Worn", "Used", "Used", "Good", "New", "Pristine"];
const STAGE = ["", "Undergraduate", "Master's", "Doctoral", "Postdoctoral", "Postdoctoral"];
const STAGE_YEARS = [0, 4, 2, 4, 2, 2];

/** The first year: how it is paid for, the major skills, and the student's own handheld and pack. */
function startStudies(ch, ctx, line) {
  const {d} = ctx;
  const social = dm(ch, "Social Background");
  const funding = FUNDING[clamp(d(10, "Funding, with the Social Background DM", {table: FUNDING.map((x, i) => [i, i, x]), mod: social}) + social, 0, 15)];
  line.push(`Funding: ${funding}`);
  if ( /Heavy/.test(funding) ) {
    const v = rollText("1D10x1000", d);
    ch.debt += v;
    line.push(`Debt +${thousands(v)}cr`);
  }
  if ( /Modest/.test(funding) ) {
    const v = d(6, "Modest Debt, 1D6 x1,000cr") * 1000;
    ch.debt += v;
    line.push(`Debt +${thousands(v)}cr`);
  }
  if ( /Sponsor/.test(funding) ) {
    ctx.S.sponsor = 1;
    ch.sponsor = 1;
    ch.perks.push({text: "University: you owe your corporate sponsor one term of employment. Breaking the contract is +3D10 Heat."});
  }
  if ( /strings/.test(funding) ) ch.perks.push({text: "University: your family paid, and expects something in return. Settle what with your GM."});

  const gained = [];
  for ( const x of ctx.assign.skills ) {
    const y = gainSkill(ch, x, ctx, {add: 0});
    if ( y ) gained.push(y.replace(/ \d+% to/, ""));
  }
  line.push(`Major skills: ${gained.join(", ")}`);
  const [quality, condition] = rollTogether(d, [
    {sides: 10, label: "Quality, with the Social Background DM", info: {table: HANDHELD_QUALITY.map((x, i) => [i, i, x]), mod: social}},
    {sides: 10, label: "Condition, with the Social Background DM", info: {table: HANDHELD_CONDITION.map((x, i) => [i, i, x]), mod: social}}
  ], "Your handheld").map(x => clamp(x + social, 0, 15));
  for ( const text of ["Small Backpack (Standard, New)", "Digital Survival Guide (Standard, New)", `Handheld (${HANDHELD_QUALITY[quality]}, ${HANDHELD_CONDITION[condition]})`] ) {
    line.push(`Gear: ${ctx.gear.addItem(ch, text, {})}`);
  }
  line.push(...applyEffect(ch, "2 rolls on the Personal Effects Table", ctx));
}

/**
 * One year (or more) of University: the skills, the term's event and result, a life event, and the Examination that
 * decides whether the degree is gained. Writes a history entry and returns it.
 */
export function studyTerm(ch, ctx) {
  const S = ch.career, career = ctx.careers.university;
  const {d, choose} = ctx;
  const stage = S.stage = (S.stage || 0) + 1;
  const years_ = STAGE_YEARS[stage], line = [];
  const here = contextFor(ch, ctx, `University, ${STAGE[stage]}`);
  const entry = {t: `University, ${STAGE[stage]}: ${S.assign}`, age: `${ch.age}-${ch.age + years_}`, lines: line};
  ch.history.push(entry);
  S.terms++;
  const enterRank = S.rank;
  if ( stage === 2 ) S.rank = 4;
  if ( stage === 3 ) S.rank = 7;

  if ( stage === 1 ) startStudies(ch, here, line);
  else if ( years_ === 2 ) tableSkill(ch, here, here.assign.skills[d(10, `${here.assign.name} table`, {table: tableOfList(here.assign.skills.map(x => x || "Nothing"))}) - 1], line);
  else {
    const table = choose(career.personal, "Choose a skill table", x => x.name);
    const rolls = rollTogether(d, [
      {sides: 10, label: `${table.name} table`, info: {table: tableOfList(table.rows.map(x => x || "Nothing"))}},
      {sides: 10, label: `${here.assign.name} table, 1 of 2`, info: {table: tableOfList(here.assign.skills.map(x => x || "Nothing"))}},
      {sides: 10, label: `${here.assign.name} table, 2 of 2`, info: {table: tableOfList(here.assign.skills.map(x => x || "Nothing"))}}
    ], "What you learn this year");
    tableSkill(ch, here, table.rows[rolls[0] - 1], line);
    for ( let i = 1; i < 3; i++ ) tableSkill(ch, here, here.assign.skills[rolls[i] - 1], line);
  }
  giveTalent(ch, "UNIVERSITY", "university", line, here);
  Object.assign(here, {adv: true, merits: S.merits, demerits: S.demerits});

  const event = rowFor(career.deploy, d(10, "Term event", {table: tableOfNamed(career.deploy)}));
  line.push(`Term event: ${event.name}`);
  const rolled = d(10, `Term Result: ${event.name}`, {table: event.res.rows.map(x => [x.lo, x.hi, (x.lines || []).join(" ")])});
  const done = applyResult(ch, here, rowFor(event.res.rows, rolled).lines, "University");
  line.push(`Term Result: rolled ${rolled}`, ...done.out);
  entry.story = done.story;
  const life = lifeEvent(ch, here);
  entry.life = life.shift();
  line.push(`Life event: ${entry.life}`, ...life);
  S.merits = here.merits;
  S.demerits = here.demerits;

  // The Examination, once and then once more if it fails (the repeated year is harder by 10).
  let passed = false;
  if ( !here.expelled ) {
    const list = here.assign.adv || here.assign.skills;
    for ( let k = 0; k < 2 && !passed; k++ ) {
      const pick = d(10, `Examination skill: 1-3 ${list[0]}, 4-6 ${list[1]}, 7-8 ${list[2]}, 9-10 ${list[3]}`, {table: [[1, 3, list[0]], [4, 6, list[1]], [7, 8, list[2]], [9, 10, list[3]]]});
      const odds = oddsFor(ch, here, list[pick <= 3 ? 0 : pick <= 6 ? 1 : pick <= 8 ? 2 : 3]);
      const tn = odds.tn + (career.advDm[Math.min(9, S.rank - 1)] || 0) + (here.advMod || 0) + k * 10, x = d(100, `Examination${k ? ", repeated year" : ""}, using ${skillName(odds.skill)}`, {check: {tn}, table: successTable(tn)});
      passed = x === 1 || (x !== 100 && x <= tn);
      line.push(`Examination${k ? " (repeated year)" : ""}: ${skillName(odds.skill)}, Target ${tn}, rolled ${x}: ${passed ? "passed" : "failed"}`);
      if ( passed ) {
        const honors = tn - x >= 20 || x === 1;
        S.rank = stage === 1 ? (honors ? 3 : 2) : stage === 2 ? (honors ? 6 : 5) : stage === 3 ? 8 : stage === 4 ? 9 : 10;
        S.honors = honors;
      } else {
        learn(odds.skill, here, line);
        if ( !k ) ch.age += 1;
      }
    }
  }
  if ( !passed ) S.rank = enterRank;
  S.stopped = !passed;
  if ( passed ) {
    const row = career.ranks[0].rows[S.rank - 1];
    line.push(row.title);
    ch.degree = Math.max(ch.degree || 0, S.rank);
    ch.degreeName = `${row.title}, ${S.assign}`;
    if ( stage <= 3 ) ch.degrees = (ch.degrees || 0) + 1;
    for ( const x of row.bonus ) line.push(...applyEffect(ch, x, here, "University"));
  }
  years(ch, years_, line, here);
  closeTerm(ch, S, line, here, false);
  if ( here.jail ) S.jail = 1;
  entry.rank = career.ranks[0].rows[S.rank - 1].title;
  return entry;
}

/** Whether the student is admitted to the next stage: General Education against a Challenging roll, unless graduated with honors. */
export function admit(ch, ctx) {
  const S = ch.career;
  if ( S.stopped || (S.stage || 0) >= 5 ) return false;
  if ( S.honors ) return true;
  const g = ch.attr["General Education"], tn = g + dm(ch, "General Education") - 20, r = ctx.d(100, "Graduate admission: General Education", {check: {tn}, table: successTable(tn)}), ok = r <= tn;
  ch.history.push({t: "Graduate admission", age: ch.age, lines: [`General Education: Target ${tn}, rolled ${r}: ${ok ? "admitted" : "refused"}`]});
  if ( !ok ) S.stopped = 1;
  return ok;
}

const YEARS = [20, 15, 12, 10, 8, 6, 4, 3, 2, 1];

/**
 * Go to prison. A sentence (cut by Heat, helped by Social Background or a legal Contact), a facility and an Assignment;
 * Heat is halved. The career being served is kept in `back`, to return to.
 * @param {number} [mod]  Added to the Sentence roll.
 */
export function enterPrison(ch, ctx, mod = 0) {
  const {d} = ctx;
  const back = ch.career, career = ctx.careers.incarceration, social = ch.attr["Social Background"];
  const help = social >= 70 || alive(ch.people).some(p => /legal/i.test(p.type) && p.kind !== "Enemy") ? 1 : 0;
  const sm = mod - Math.floor(ch.heat / 25) + help;
  const rolls = rollTogether(d, [
    {sides: 10, label: "Sentence, with Heat and legal help", info: {mod: sm, table: YEARS.map((x, i) => [i + 1, i + 1, `${x} year${x > 1 ? "s" : ""}`])}},
    {sides: 10, label: "Facility", info: {table: [[1, 2, "Penal Labor Colony"], [3, 4, "Prison Hulk"], [5, 7, "Colonial Prison"], [8, 9, "Coalition Penitentiary"], [10, 10, "Work Farm"]]}},
    {sides: 10, label: "Assignment", info: {table: tableOfNamed(career.assign)}}
  ], "Sentencing");
  const sentence = YEARS[clamp(rolls[0] + sm, 1, 10) - 1], f = rolls[1];
  // [facility, the skill it teaches, parole modifier, severity modifier]
  const facility = f <= 2 ? ["Penal Labor Colony", "Vacc Suit", 0, 1] : f <= 4 ? ["Prison Hulk", "Zero G Adaptation", -1, 0] : f <= 7 ? ["Colonial Prison", "Bribery", 0, 0]
    : f <= 9 ? ["Coalition Penitentiary", "Body Language", 0, 0] : ["Work Farm", "Agriculture (Colonial)", 1, 0];
  ch.heat = Math.floor(ch.heat / 2);
  let assignment = rowFor(career.assign, rolls[2]);
  while ( f >= 8 && f <= 9 && /Hustler/.test(assignment.name) ) assignment = rowFor(career.assign, d(10, "Assignment again. Hustler is not available at this facility", {table: tableOfNamed(career.assign)}));
  ch.career = {
    id: "incarceration", name: "Incarceration", assign: assignment.name, sub: facility[0], ladder: 0, rank: 1, terms: 0, full: 0, years: 0, served: 0,
    sentence, merits: 0, demerits: 0, advMod: 0, from: ch.age, parole: facility[2], sevMod: facility[3], back, env: ch.origin.env
  };
  const line = [];
  ch.history.push({t: `Incarceration: ${facility[0]}`, age: ch.age, lines: line});
  line.push(`Sentence: ${sentence} years`, "Heat is halved on sentencing", `Assignment: ${assignment.name}`);
  for ( const x of ["Streetwise", "Awareness / Notice", facility[1]] ) line.push(gainSkill(ch, x, ctx));
  const here = contextFor(ch, ctx, "Incarceration");
  rankBonus(ch, here, ch.career, 1, 1, line);
  harden(ch, career.hardened || "Helplessness: Loss of Autonomy");
}

/** One stretch of a sentence (up to four years): skills, the stretch's event and result, a life event, Advancement, parole. */
export function serveStretch(ch, ctx) {
  const S = ch.career, career = ctx.careers.incarceration;
  const {d, choose} = ctx;
  const stretchYears = Math.min(4, S.sentence - S.served), line = [];
  const here = contextFor(ch, ctx, `Incarceration, Stretch ${S.terms + 1}`);
  const entry = {t: `Incarceration, Stretch ${S.terms + 1}: ${S.assign}`, age: `${ch.age}-${ch.age + stretchYears}`, lines: line};
  ch.history.push(entry);
  if ( !S.terms ) for ( const x of here.assign.adv || [] ) line.push(gainSkill(ch, x, ctx));
  S.terms++;
  if ( stretchYears >= 4 ) S.full++;

  // A long stretch earns a roll on a skill table of choice as well as the Assignment's.
  const tables = career.personal.filter((p, i) => i < 3 || ch.attr.Intellect >= 70);
  const table = stretchYears >= 3 ? choose(tables, "Choose a skill table", x => x.name) : null;
  const asks = (table ? [{sides: 10, label: `${table.name} table`, info: {table: tableOfList(table.rows.map(x => x || "Nothing"))}}] : [])
    .concat(Array.from({length: table ? 2 : 1}, (x, i) => ({sides: 10, label: `${here.assign.name} table${table ? `, ${i + 1} of 2` : ""}`, info: {table: tableOfList(here.assign.skills.map(x => x || "Nothing"))}})));
  const rolls = rollTogether(d, asks, "What you learn this stretch");
  if ( table ) tableSkill(ch, here, table.rows[rolls.shift() - 1], line);
  for ( const roll of rolls ) tableSkill(ch, here, here.assign.skills[roll - 1], line);

  Object.assign(here, {adv: true, payOn: 0, merits: S.merits, demerits: S.demerits, sentence: 0, advMod: S.advMod});
  const event = rowFor(career.deploy, d(10, "Stretch event", {table: tableOfNamed(career.deploy)}));
  line.push(`Stretch event: ${event.name}`);
  const rolled = d(10, `Result: ${event.name}`, {table: event.res.rows.map(x => [x.lo, x.hi, (x.lines || []).join(" ")])});
  const done = applyResult(ch, here, rowFor(event.res.rows, rolled).lines, "Incarceration");
  line.push(`Result: rolled ${rolled}`, ...done.out);
  entry.story = done.story;
  const life = lifeEvent(ch, here);
  entry.life = life.shift();
  line.push(`Life event: ${entry.life}`, ...life);
  S.merits = here.merits;
  S.demerits = here.demerits;
  S.advMod = here.advMod || 0;
  S.sentence = clamp(S.sentence + (here.sentence || 0), 1, 20);
  advance(ch, here, S, line, {ocs: false});
  years(ch, stretchYears, line, here);
  S.served += stretchYears;
  closeTerm(ch, S, line, here, true);

  if ( S.served >= S.sentence ) {
    S.out = 1;
    line.push("Sentence served: released");
  } else if ( S.served * 2 >= S.sentence ) {
    // Half the sentence served: a parole roll, helped by the record.
    const roll = d(10, "Parole, with your record", {mod: S.merits - S.demerits + (S.parole || 0), table: [[-99, 7, "Refused"], [8, 99, "Paroled"]]}), total = roll + S.merits - S.demerits + (S.parole || 0);
    line.push(`Parole: ${total}: ${total >= 8 ? "paroled" : "refused"}`);
    if ( total >= 8 ) {
      S.out = 1;
      ch.perks.push({text: `On Parole for ${S.sentence - S.served} years`});
    }
  }
  entry.rank = `Rank ${S.rank}, ${career.ranks[0].rows[S.rank - 1].title}`;
  return entry;
}

/**
 * The Streets: there is no choosing to leave. A D10 with the record (and the Assignment) against 10 gives a Stroke of
 * Luck, which is the way out. A Stroke of Luck from the term itself takes it at once.
 * @returns {boolean}  Whether the character is out.
 */
export function gettingOut(ch, ctx) {
  const S = ch.career, last = ch.history.at(-1).lines;
  if ( S.luck ) {
    S.luck = 0;
    last.push("Getting Out: a Stroke of Luck");
    ch.recruitMod = 5;
    ch.outTried = 0;
    return true;
  }
  const record = clamp(S.merits - S.demerits, -3, 3) + (/Hikikomori/i.test(S.assign) ? -3 : /Trustafarian|Socialite/i.test(S.assign) ? 3 : 0) + (S.outMod || 0);
  const total = ctx.d(10, "Getting Out, with your record", {mod: record, table: [[-99, 9, "You stay"], [10, 99, "Stroke of Luck"]]}) + record;
  S.outMod = 0;
  const ok = total >= 10;
  last.push(`Getting Out: ${total}: ${ok ? "a Stroke of Luck" : "you stay"}`);
  if ( ok ) {
    ch.recruitMod = 5;
    ch.outTried = 0;
  }
  return ok;
}

/**
 * The step after a term, whatever happened in it. A career lost is left first (so that prison does not lead back to
 * it); a character convicted goes to prison, serves the sentence and leaves it.
 * @returns {boolean}  Whether the character is still in a career.
 */
export function afterTerm(ch, ctx, o = {}) {
  const S = ch.career;
  if ( !S ) return false;
  if ( S.fired ) musterOut(ch, ctx, o);
  if ( S.jail ) {
    const mod = S.jail - 1;
    S.jail = 0;
    enterPrison(ch, ctx, mod);
    while ( ch.career && ch.career.id === "incarceration" && !ch.career.out ) serveStretch(ch, ctx);
    if ( ch.career && ch.career.id === "incarceration" ) musterOut(ch, ctx);
  }
  return !!ch.career;
}
