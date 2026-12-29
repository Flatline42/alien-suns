/**
 * One term of a career, as far as its results: the skills learned, the Contract Deployment, what it did to the
 * character and the life event. A port of the first part of the app's `Gen.term`. The life event, Advancement, aging and closing the term
 * come after (they are separate steps in later files); `runTerm` stops after the life event and hands back what they need.
 *
 * A character is in the app's file shape. The term is written to `character.history` as it goes.
 */
import {hardLife, rimJacket, teamLoss} from "./recon.mjs";
import {gainSkill, bestAttribute} from "./chargen.mjs";
import {applyEffect} from "./effects.mjs";
import {careerContext, dm} from "./career.mjs";
import {lifeEvent} from "./life-events.mjs";
import {createGear} from "./starting-gear.mjs";
import {normalize, nameKey} from "./skill-names.mjs";
import {rollTogether, tableOfList, tableOfNamed} from "./prompts.mjs";

/** What the first term gives for each skill of the Assignment: the four main skills, then the other six. */
export const START = {all: [50, 40], colonials: [45, 35], peacekeepers: [45, 35], enforcement: [45, 35], recon: [55, 45], criminals: [35, 30], streets: [35, 30]};

/** The row of a table whose range holds the roll, or the last row. Rows are `{lo, hi}`. */
const rowFor = (rows, roll) => rows.find(r => roll >= r.lo && roll <= r.hi) ?? rows.at(-1);
const plus = n => `${n >= 0 ? "+" : ""}${n}`;
const skillName = s => `${s.n}${s.f ? ` (${s.f})` : ""}`;

/** Whether a skill name is one of the Assignment's main skills (its Advancement list, or its first four). */
function mainSkills(ctx, assign) {
  const nameOf = x => ctx.resolve(x)?.skill?.n ?? x;
  const main = (assign.adv || assign.skills.slice(0, 4)).map(nameOf);
  return x => main.includes(nameOf(x)) ? 1 : 0;
}

/** The Target Number a skill gives: the skill's level (10% if the character has not got it) plus its attribute's DM. */
export function oddsFor(ch, ctx, name) {
  const found = ctx.resolve(name);
  if ( !found?.skill ) return null;
  const known = ch.skills.find(s => s.n === found.skill.n);
  const skill = known ?? {n: found.skill.n, v: 10, a: bestAttribute(ch, found.skill), no: 1};
  return {skill, tn: skill.v + dm(ch, skill.a)};
}

/** A skill that came from a failed roll is learned the hard way: a D4 of progress. */
export function learn(skill, ctx, line) {
  if ( skill.no || ctx.failGain === false ) return;
  const gained = ctx.d(4, `Learned from the failed roll: ${skillName(skill)}`);
  skill.v = Math.min(100, skill.v + gained);
  line.push(`Learned the hard way: ${skillName(skill)} +${gained}`);
}

/** A skill from a table row: a skill, a bonus to apply, or "Additional roll" (pick an Assignment skill). */
export function tableSkill(ch, ctx, text, line) {
  if ( !text ) return;
  if ( /Additional roll/i.test(text) ) return tableSkill(ch, ctx, ctx.choose(ctx.assign.skills.filter(Boolean), "Additional roll: choose an Assignment skill"), line);
  if ( /^[+-]\d/.test(text) ) { line.push(...applyEffect(ch, text, ctx)); return; }
  const gained = gainSkill(ch, text, ctx, {focus: /Local Expert/i.test(text) ? ctx.home : undefined, env: ctx.S.env});
  if ( gained ) line.push(gained);
  else ch.todo.push({from: ctx.career.name, text: `Skill not recognized: ${text}`});
}

/**
 * What a result does: each line is applied to the character; a "Roll 1D10" followed by numbered lines is rolled and
 * only the line that was rolled applies. Returns what happened and the story the result tells.
 * @param {string[]} lines  The result's lines.
 * @param {string} src      Where it came from (the career's name).
 */
export function applyResult(ch, ctx, lines, src) {
  const out = [], story = [];
  const one = text => {
    const done = applyEffect(ch, text, ctx, src);
    const sentences = normalize(text).replace(/^\u2022\s*/, "").split(/(?<=[.!?])\s+(?=[A-Z+-])/)
      .filter(x => !/^[+-]?\d|^(Gain|Lose|Take|Roll|Promoted|Demoted|You may (?:not )?roll|Choose|Reduce)\b/.test(x));
    if ( sentences.length && sentences.join(" ").length > 12 ) story.push(sentences.join(" "));
    out.push(...done);
  };
  for ( let i = 0; i < lines.length; i++ ) {
    if ( /^(Choose or )?Roll 1D10:?$/i.test(lines[i].trim()) ) {
      const table = lines.slice(i + 1).map(x => /^(\d+)(?:-(\d+))?:\s*(.*)$/.exec(normalize(x))).filter(Boolean).map(g => [Number(g[1]), Number(g[2] || g[1]), g[3]]);
      const rolled = ctx.d(10, "What this result does to you: roll 1D10", {table});
      let on = null;
      for ( i++; i < lines.length; i++ ) {
        const g = /^(\d+)(?:-(\d+))?:\s*(.*)$/.exec(normalize(lines[i]));
        if ( g ) {
          on = rolled >= Number(g[1]) && rolled <= Number(g[2] || g[1]);
          if ( !on ) continue;
          story.push(g[3].replace(/:$/, ""));
          out.push(`Rolled ${rolled}`);
          if ( /\d|Gain/.test(g[3]) ) out.push(...applyEffect(ch, g[3], ctx, src));
        } else if ( on ) one(lines[i]);
      }
      break;
    }
    one(lines[i]);
  }
  return {story: story.join(" "), out};
}

/** The skills of the first term: the Assignment's skills, the main four at the higher level. */
function firstTermSkills(ch, ctx, line) {
  const {S, assign} = ctx;
  const [high, low] = START[S.id] ?? START.all;
  const main = mainSkills(ctx, assign);
  const gained = [];
  const ordered = assign.skills.slice().sort((a, b) => main(b) - main(a));
  for ( const name of ordered ) {
    const level = main(name) ? high : low;
    const done = gainSkill(ch, name, ctx, {focus: /Local Expert/i.test(name) ? ctx.home : undefined, env: S.env, first: level, least: level, add: 0});
    if ( done ) gained.push(done.replace(/ \d+% to/, ""));
    else if ( /^[+-]\d/.test(name) ) line.push(...applyEffect(ch, name, ctx));
  }
  line.push(`Assignment skills: ${gained.join(", ")}`);
}

/** Later terms: one roll on a skill table of the player's choice and two on the Assignment's, and the Talent grows. */
function laterTermSkills(ch, ctx, line, o) {
  const {S, career, assign, d, choose} = ctx;
  const tables = career.personal.filter((p, i) => i < 3 || ch.attr.Intellect >= 70);
  const table = o.col != null && tables[o.col] ? tables[o.col] : choose(tables, "Choose a skill table", x => x.name);
  const rolls = rollTogether(d, [
    {sides: 10, label: `${table.name} table`, info: {table: tableOfList(table.rows.map(x => x || "Nothing"))}},
    {sides: 10, label: `${assign.name} table, 1 of 2`, info: {table: tableOfList(assign.skills.map(x => x || "Nothing"))}},
    {sides: 10, label: `${assign.name} table, 2 of 2`, info: {table: tableOfList(assign.skills.map(x => x || "Nothing"))}}
  ], "What you learn this term");
  line.push(`${table.name} table:`);
  tableSkill(ch, ctx, table.rows[rolls[0] - 1] || table.rows.find(Boolean), line);
  for ( let i = 1; i < 3; i++ ) tableSkill(ch, ctx, assign.skills[rolls[i] - 1], line);
  const talent = ch.talents.find(t => t.career === S.id);
  if ( talent ) {
    talent.v = Math.min(100, talent.v + 10);
    line.push(`Talent: ${talent.n} ${talent.v}%`);
  }
}

/** Which deployment the roll gave. A career with several groups may send the roll on to another group's table. */
function chooseDeployment(ctx) {
  const {career, S, subx, d} = ctx;
  const mod = subx?.deploy || 0;
  const shown = rows => rows.map(x => [x.lo, Math.min(x.hi, 99), (x.name || x.ref || "") + (x.dm != null && !career.oldStyle && x.name ? ` (${x.dm >= 0 ? "+" : ""}${x.dm})` : "")]);
  const first = career.deployGroups ? career.deployGroups[S.group && career.deployGroups[S.group] ? S.group : Object.keys(career.deployGroups)[0]] : career.deploy;
  const roll = Math.max(1, Math.min(10, d(10, "Contract Deployment: what you were sent to do", {table: shown(first), mod}) + mod));
  const groups = career.deployGroups;
  if ( !groups ) return rowFor(career.deploy, roll);
  const names = Object.keys(groups);
  let group = S.group && names.includes(S.group) ? S.group : names[0];
  let found = rowFor(groups[group], roll);
  if ( found.ref ) {
    group = names.find(x => nameKey(x).startsWith(nameKey(found.ref))) || names[0];
    found = rowFor(groups[group].filter(x => x.name), d(10, `Contract Deployment, second roll: ${group}`, {table: shown(groups[group].filter(x => x.name))}));
  }
  return found;
}

/** How well the deployment went, as a rung of the result ladder, from the roll against the Target Number. */
function rungFor(target, rolled) {
  const margin = target - rolled;
  return rolled === 100 ? "cf" : rolled === 1 ? "cs" : margin <= -35 ? "bf" : margin <= -15 ? "af" : margin <= 14 ? "av" : margin <= 34 ? "s" : "gs";
}

/**
 * Serve the start of a term: the skills learned, the Contract Deployment and its result. The character must be in a
 * career (`character.career`). Writes a history entry and returns what the later steps of the term need.
 * @param {object} ch   The character.
 * @param {object} ctx  `context()` from chargen.mjs plus `careers`, `talents`, `stressors`.
 * @param {object} [o]  `{col, skill}`: the skill table and the deployment skill the player chose.
 * @returns {{entry: object, ctx: object, line: string[], deployment: object}|null}
 */
export function runTerm(ch, ctx, o = {}) {
  const S = ch.career;
  if ( !S ) return null;
  const career = ctx.careers[S.id];
  const gear = ctx.gear ?? createGear({weapons: ctx.weapons, armor: ctx.armor, items: ctx.items, cards: ctx.cards}, ctx.d);
  const here = careerContext(ch, S, {...ctx, gear});
  const line = [];
  here.where = `${career.name}, term ${S.terms + 1}`;
  const entry = {t: `${career.name}, term ${S.terms + 1}: ${S.assign}`, age: `${ch.age}-${ch.age + career.termYears}`, lines: line};
  ch.history.push(entry);
  S.terms++;

  if ( S.terms === 1 ) firstTermSkills(ch, here, line);
  else laterTermSkills(ch, here, line, o);

  if ( S.id === "recon" ) hardLife(ch, S, line, here);

  Object.assign(here, {adv: true, payOn: 1, merits: S.merits, demerits: S.demerits, advMod: S.advMod, findings: S.findings});

  const deployment = chooseDeployment(here);
  entry.dep = deployment.name;
  entry.story = deployment.desc || "";
  if ( S.id === "recon" && /^beyond the rim$/i.test(deployment.name) ) line.push(rimJacket(ch, 1, gear));
  let critical = false;
  if ( career.oldStyle ) {
    line.push(`Contract Deployment: ${deployment.name}`);
    const rolled = here.d(10, `Term Result: how the ${deployment.name} deployment went`, {table: deployment.res.rows.map(x => [x.lo, x.hi, (x.lines || []).join(" ")])}), row = rowFor(deployment.res.rows, rolled);
    const done = applyResult(ch, here, row.lines || [], career.name);
    line.push(`Term Result: rolled ${rolled}`);
    entry.story = (entry.story ? `${entry.story} ` : "") + done.story;
    line.push(...done.out);
  } else {
    line.push(`Contract Deployment: ${deployment.name} (${plus(deployment.dm)})`);
    // The Assignment's skills are looked up twice, as the app does: looking up "Martial Arts" rolls a die each time.
    const ranked = () => here.assign.skills.map(x => oddsFor(ch, here, x)).filter(Boolean).sort((a, b) => b.tn - a.tn);
    let best = o.skill && oddsFor(ch, here, o.skill);
    ranked();
    best ||= ranked()[0] || {skill: {n: "none", v: 10, no: 1}, tn: 10};
    const target = best.tn + deployment.dm + (here.subx?.roll || 0);
    const rung = id => (career.results.find(x => x.id === id) || {name: id}).name;
    const ladder = [[1, 1, rung("cs")], [2, target - 35, rung("gs")], [Math.max(2, target - 34), target - 15, rung("s")], [Math.max(2, target - 14), Math.min(99, target + 14), rung("av")],
      [Math.max(2, target + 15), Math.min(99, target + 34), rung("af")], [Math.max(2, target + 35), 99, rung("bf")], [100, 100, rung("cf")]].filter(x => x[0] <= x[1]);
    const rolled = here.d(100, `Term Result: how the ${deployment.name} deployment went, using ${skillName(best.skill)}`, {table: ladder, check: {tn: target}});
    const result = career.results.find(x => x.id === rungFor(target, rolled)) || career.results[0];
    critical = rungFor(target, rolled) === "cf";
    line.push(`Term Result, ${skillName(best.skill)}: Target ${target}, rolled ${rolled}: ${result.name}`);
    if ( target - rolled < 0 && rolled !== 1 ) learn(best.skill, here, line);
    const done = applyResult(ch, here, result.lines, career.name);
    entry.story = (entry.story ? `${entry.story} ` : "") + done.story;
    entry.result = result.name;
    line.push(...done.out);
  }

  if ( critical && S.id === "recon" ) teamLoss(ch, here, line);

  // The life event. Pay is worth its usual amount during it.
  const pay = here.pay;
  here.pay = 1;
  const event = lifeEvent(ch, here);
  here.pay = pay;
  entry.life = event.shift();
  line.push(`Life event: ${entry.life}`, ...event);
  return {entry, ctx: here, line, deployment};
}
