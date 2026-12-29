/**
 * The end of a career term: Advancement (and Officer Candidate School), promotion, the years passing with the Aging
 * Check, the people left behind after a long run in cryo-sleep, and the Bonds that suffer from time apart. A port of
 * the rest of the app's `Gen.term`, `advance`, `years`, `leftBehind` and `close`.
 *
 * `finishTerm` takes what `runTerm` (term.mjs) returned and carries on from the life event.
 */
import {applyEffect} from "./effects.mjs";
import {rankBonus} from "./benefits.mjs";
import {attributeDM} from "../rolls/engine.mjs";
import {MILITARY, dm, attr} from "./career.mjs";
import {oddsFor, learn} from "./term.mjs";
import {rollTogether} from "./prompts.mjs";
import {alive} from "./life-events.mjs";

/** A roll under a Target Number: a 1 always works, a 100 never does. */
export const successTable = tn => [[1, 1, "Success"], [2, Math.min(99, tn), "Success"], [Math.max(2, tn + 1), 99, "Failure"], [100, 100, "Failure"]].filter(x => x[0] <= x[1]);

const skillName = s => `${s.n}${s.f ? ` (${s.f})` : ""}`;

/**
 * Advancement: a roll with a skill of the Assignment to move up a Rank, or Officer Candidate School for a senior
 * enlisted rank. Does nothing unless the term allowed an Advancement roll (`ctx.adv`).
 * @param {object} o  `{ocs}`: `false` leaves Officer Candidate School out.
 */
export function advance(ch, ctx, S, line, o = {}) {
  const {career: c, d} = ctx, ladder = c.ranks[S.ladder];
  if ( !ctx.adv || !ladder ) return;
  const top = ladder.rows.length, officer = c.ranks.findIndex(r => /officer/i.test(r.title));
  if ( officer > 0 && S.ladder === 0 && S.rank >= 4 && o.ocs !== false ) {
    const g = ch.attr["General Education"], tn = g + dm(ch, "General Education") - 30 + S.advMod;
    if ( tn >= 35 ) {
      const r = d(100, "Officer Candidate School, in place of Advancement: General Education", {check: {tn}, table: successTable(tn)});
      S.advMod = 0;
      line.push(`Officer Candidate School: Target ${tn}, rolled ${r}: ${r <= tn ? "commissioned" : "not accepted"}`);
      if ( r <= tn ) {
        S.ladder = officer;
        S.rank = 1;
        const bonus = [];
        rankBonus(ch, ctx, S, 1, 1, bonus);
        line.push(`Rank 1, ${c.ranks[officer].rows[0].title}`, ...bonus);
      }
      return;
    }
  }
  if ( S.rank >= top ) { line.push("Already at the top Rank"); return; }
  const list = ctx.assign.adv || ctx.assign.skills.slice(0, 4);
  const pick = d(10, `Advancement skill: 1-3 ${list[0]}, 4-6 ${list[1]}, 7-8 ${list[2]}, 9-10 ${list[3]}`, {table: [[1, 3, list[0]], [4, 6, list[1]], [7, 8, list[2]], [9, 10, list[3]]]});
  const name = list[pick <= 3 ? 0 : pick <= 6 ? 1 : pick <= 8 ? 2 : 3];
  const odds = oddsFor(ch, ctx, name);
  if ( !odds ) { line.push(`Advancement skill not recognized: ${name}`); return; }
  const mod = c.advDm[S.rank - 1] || 0, tn = odds.tn + mod + S.advMod, r = d(100, `Advancement to Rank ${S.rank + 1}, using ${skillName(odds.skill)}`, {check: {tn}, table: successTable(tn)});
  const ok = r === 1 || (r !== 100 && r <= tn);
  S.advMod = 0;
  line.push(`Advancement: ${skillName(odds.skill)}, Target ${tn}, rolled ${r}: ${ok ? "success" : "failure"}`);
  if ( ok ) line.push(ctx.promote(1));
  else learn(odds.skill, ctx, line);
}

/** The Build the Aging Check uses: fixed on the sheet, or the average of four attributes (or the formula, if the world says so). */
const build = (ch, formula) => ch.buildFix ? Number(ch.buildFix)
  : formula === "formula" ? attr(ch, "Strength") + attr(ch, "Stamina") - attr(ch, "Agility")
    : Math.round((attr(ch, "Strength") + attr(ch, "Stamina") + attr(ch, "Dexterity") + attr(ch, "Agility")) / 4);

/** Years pass. From 40 on an Aging Check is made for the body and for the mind, and a failure costs an attribute. */
export function years(ch, n, line, ctx) {
  const {d} = ctx;
  ch.age += n;
  if ( ch.age < 40 ) return;
  const A = ch.attr;
  const body = build(ch, ctx.buildFormula), bodyTarget = body + attributeDM(body);
  const mind = Math.round((A.Intellect + A.Recall + A["General Education"] + A.Intuition + A.Empathy) / 5), mindTarget = mind + attributeDM(mind);
  const [bodyRoll, mindRoll] = rollTogether(d, [
    {sides: 100, label: "Aging, body: Build", info: {check: {tn: bodyTarget}, table: successTable(bodyTarget)}},
    {sides: 100, label: "Aging, mind: average of Intellect, Recall, General Education, Intuition and Empathy", info: {check: {tn: mindTarget}, table: successTable(mindTarget)}}
  ], `Aging Check, age ${ch.age}`);
  // A failed check costs one of four attributes, by a D10, and a D10 of points.
  const loss = names => {
    const [which, amount] = rollTogether(d, [
      {sides: 10, label: "Which Attribute", info: {table: [[1, 3, names[0]], [4, 5, names[1]], [6, 7, names[2]], [8, 10, names[3]]]}},
      {sides: 10, label: "How much is lost"}
    ], "The Aging Check failed");
    const a = which <= 3 ? names[0] : which <= 5 ? names[1] : which <= 7 ? names[2] : names[3], was = A[a];
    A[a] = Math.max(1, was - amount);
    line.push(`Aging: ${a} ${was} to ${A[a]}`);
  };
  if ( bodyRoll > bodyTarget && bodyRoll !== 1 ) loss(["Strength", "Stamina", "Dexterity", "Agility"]);
  if ( mindRoll > mindTarget && mindRoll !== 1 ) loss(["Intellect", "Recall", "Empathy", "Composure"]);
}

/** After a long run in cryo-sleep: a D10 of 1-3 loses a Contact or Ally from outside the career. */
export function leftBehind(ch, S, line, ctx) {
  const {d, choose} = ctx;
  const people = alive(ch.people).filter(p => /^(Contact|Ally)$/.test(p.kind) && !(p.from || "").startsWith(S.name));
  if ( !people.length ) return;
  if ( d(10, "Left Behind: who is still there after the run", {table: [[1, 3, "You lose one Contact or Ally from outside this career"], [4, 10, "Everyone is still there"]]}) > 3 ) { line.push("Left Behind: everyone is still there"); return; }
  const x = choose(people, "Left Behind: choose the Contact or Ally you lose", p => `${p.kind}: ${[p.npc && p.npc.name || p.known && p.known.name, p.type, p.rel, p.note].filter(Boolean).join(", ") || p.from}`);
  ch.people.splice(ch.people.indexOf(x), 1);
  const who = [x.npc && x.npc.name || x.known && x.known.name, x.type, x.rel, x.note].filter(Boolean).join(", ") || x.from;
  line.push(`Left Behind: you lost touch with your ${x.kind} (${who})`);
}

/** Years a term ages the character in these careers, whatever the calendar says (Navy and Marines ship out in cryo-sleep). */
const TERM_AGES = {navy: 2, marines: 2, recon: 1};
export const agesBy = (id, career) => TERM_AGES[id] || career.termYears;

/**
 * The term is over. Time apart wears on the Bonds: a D10 off each one if the character was away (a war, a ship), or off
 * the strongest one if not. RECON is sent further out, so it is 2D10, and a teammate who serves alongside the character
 * does not drift away. A Bond that falls to nothing is broken. Writes `S.years`.
 * @param {boolean} away
 */
export function closeTerm(ch, S, line, ctx, away) {
  const {d} = ctx;
  const far = S.id === "recon";
  const bonds = away ? alive(ch.bonds).filter(b => !(far && b.team)) : alive(ch.bonds).length ? [alive(ch.bonds).reduce((a, b) => b.score > a.score ? b : a)] : [];
  const dicePerBond = far ? 2 : 1;
  const rolled = rollTogether(d, bonds.flatMap(b => Array.from({length: dicePerBond}, () => ({sides: 10, label: `Time apart: how far the Bond with ${b.name} falls`}))), "The term is over");
  const falls = bonds.map((b, i) => rolled.slice(i * dicePerBond, (i + 1) * dicePerBond).reduce((a, x) => a + x, 0));
  // The effect reader is given only what it needs: this is no longer part of the career's own rules.
  const plain = {d, choose: ctx.choose, resolve: ctx.resolve, stressors: ctx.stressors, talents: ctx.talents};
  for ( const b of bonds ) {
    const v = falls.shift();
    b.score -= v;
    if ( b.score > 0 ) line.push(`Time apart: Bond with ${b.name} falls by ${v} to ${b.score}`);
    else {
      ch.bonds.splice(ch.bonds.indexOf(b), 1);
      line.push(`Bond broken: ${b.name}`, ...applyEffect(ch, "+2D10 Stress (Loss of a Companion)", plain));
    }
  }
  for ( const b of alive(ch.bonds) ) b.score = Math.min(b.score, ch.attr.Empathy);
  S.years = ch.age - S.from + (S.slept || 0);
}

/**
 * Carry on from the life event: what the term leaves with the career (Merits, Demerits, Findings), Advancement, the
 * years (cryo-sleep on an Interstellar run), aging, and closing the term.
 * @param {object} term  What `runTerm` returned.
 * @param {object} [o]   `{ocs}`: as for `advance`.
 */
export function finishTerm(ch, term, o = {}) {
  const {entry, ctx, line, deployment} = term;
  const S = ch.career, career = ctx.career;
  S.merits = ctx.merits;
  S.demerits = ctx.demerits;
  S.findings = ctx.findings;
  S.advMod = ctx.advMod || 0;
  if ( ctx.fired ) S.fired = 1;
  else advance(ch, ctx, S, line, o);
  if ( ctx.luck ) S.luck = 1;

  // The years that pass on the calendar and the years the character ages: the difference is spent in cryo-sleep.
  const interstellar = deployment.run === "Interstellar";
  const aged = interstellar ? 2 : agesBy(S.id, career);
  const slept = career.termYears - aged;
  if ( slept ) {
    ch.asleep = (ch.asleep || 0) + slept;
    S.slept = (S.slept || 0) + slept;
    line.push(`${interstellar ? "Interstellar" : "Traveling between star systems"}: ${career.termYears} years on the calendar, ${slept} of them in cryo-sleep. Age +${aged}`);
    entry.age = `${ch.age}-${ch.age + aged}`;
  }
  years(ch, career.termYears - slept, line, ctx);
  if ( interstellar ) leftBehind(ch, S, line, ctx);
  closeTerm(ch, S, line, ctx, MILITARY.includes(S.id) || S.id === "spacers" || /Beyond the Rim/i.test(deployment.name));
  if ( ctx.outMod ) S.outMod = ctx.outMod;
  entry.rank = `Rank ${S.rank}, ${(career.ranks[S.ladder].rows[S.rank - 1] || {}).title}`;
  if ( ctx.jail ) S.jail = 1 + (ctx.sentMod || 0);
  return entry;
}
