/**
 * What RECON does to a person, beyond the career page: hard training, being worn down, a teammate in the first term and
 * the loss of one, and the leather jacket for each deployment Beyond the Rim. The author's own rules, in the app's `hardLife`,
 * `teamLoss` and `rimJacket`; checked in tests/term.oracle.test.mjs.
 */
import {applyEffect} from "./effects.mjs";
import {alive, lose} from "./life-events.mjs";
import {rollBond} from "./origins.mjs";
import {createNames} from "./names.mjs";
import {putOn} from "./starting-gear.mjs";

const VETERAN = "Coalition RECON, trouble winding down: time with a Companion or Bond who never served reduces Stress by 1, not 1D4. With a veteran it is reduced as normal.";
const JACKET = "BTR Leather Service Jacket";

/** A combat skill: Weapons or Melee (except Weaponsmith), and Zero G Combat. */
const isCombat = (skill, ctx) => {
  const category = skill.c || ctx.resolve(skill.n)?.skill?.c;
  return ["Weapons", "Melee"].includes(category) && skill.n !== "Weaponsmith" || skill.n === "Zero G Combat";
};

/**
 * The start of a RECON term: a combat skill rises, Empathy is worn down (and no Bond may be stronger than it), the first
 * term brings a teammate who serves beside the character, and the career's mark is noted once.
 */
export function hardLife(ch, S, line, ctx) {
  const {d, choose} = ctx;
  const skills = ch.skills.filter(s => isCombat(s, ctx) && s.v < 100);
  if ( skills.length ) {
    const skill = choose(skills, "Hard training: choose the combat skill that rises", x => `${skillLabel(x)} ${x.v}%`);
    const rise = d(10, `Hard training: how much ${skillLabel(skill)} rises`), was = skill.v;
    skill.v = Math.min(100, was + rise);
    line.push(`Hard training: ${skillLabel(skill)} ${was}% to ${skill.v}%`);
  }
  const lost = d(4, "Worn down: Empathy lost"), was = ch.attr.Empathy;
  ch.attr.Empathy = Math.max(1, was - lost);
  line.push(`Worn down: Empathy ${was} to ${ch.attr.Empathy}`);
  for ( const b of alive(ch.bonds) ) {
    if ( b.score > ch.attr.Empathy ) {
      b.score = ch.attr.Empathy;
      line.push(`Bond with ${b.name} falls to ${b.score}, the same as Empathy`);
    }
  }
  if ( S.terms === 1 && !ch.bonds.some(b => b.team) ) {
    line.push(rollBond(ch, false, ctx, createNames(ctx.names, d), ctx.life, {who: "A RECON teammate", where: "With you, in the same RECON unit", st: ["Close", "", "+5"]}));
    ch.bonds.at(-1).team = 1;
  }
  if ( !ch.perks.some(p => p.text === VETERAN) ) ch.perks.push({text: VETERAN});
}

const skillLabel = s => s.f ? `${s.n} (${s.f})` : s.n;

/** After a Critical Failure: what happened to the teammate. */
export function teamLoss(ch, ctx, line) {
  const {d} = ctx;
  const mate = alive(ch.bonds).find(b => b.team);
  if ( !mate ) return;
  const roll = d(10, `Critical Failure: what happened to your teammate, ${mate.name}`, {table: [[1, 5, "They are killed"], [6, 10, "They make it back"]]});
  if ( roll > 5 ) { line.push(`Your teammate ${mate.name} made it back`); return; }
  line.push(lose(ch, mate, ctx, {how: "Killed on a RECON deployment."}), ...applyEffect(ch, "+3D10 Stress (Loss of a Companion)", ctx));
}

/**
 * The leather jacket RECON issues to those sent Beyond the Rim, with a Mission patch for each deployment there.
 * @returns {string}  The line for the history.
 */
export function rimJacket(ch, n, gear) {
  const had = ch.rim || 0;
  ch.rim = had + n;
  let jacket = ch.items.find(i => i.name === JACKET);
  const made = !jacket && !had;
  if ( made ) {
    jacket = gear.build(gear.findRef("Leather Biker Jacket"), {q: "Elite", c: "New", qty: 1});
    Object.assign(jacket, {name: JACKET, price: 0, issued: "RECON"});
    putOn(jacket, 0);
    ch.items.push(jacket);
  }
  if ( jacket ) jacket.d = `Issued by RECON to those deployed Beyond the Rim, with one Mission patch for each deployment there. Mission patches: ${ch.rim}.`;
  return `${made ? `Issued: ${JACKET}, with ` : jacket ? `${JACKET}: ` : ""}${n} Mission patch${n > 1 ? "es" : ""} for serving Beyond the Rim${ch.rim > n ? ` (${ch.rim} in all)` : ""}`;
}
