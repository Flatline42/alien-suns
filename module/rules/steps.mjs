/**
 * Building a character one step at a time, the way the web companion app's step-by-step mode does: roll Attributes and
 * origins; attempt a career; serve a term; leave a career; attempt another. Each step takes the character as it stands and
 * returns the character after it, so a step can be rolled one die at a time (see tape.mjs) and thrown away if the player
 * goes back.
 */
import {context, ORIGINS} from "./chargen.mjs";
import {generateCharacter} from "./generate.mjs";
import {backgroundsOf, createNames} from "./names.mjs";
import {fillFeatures} from "./features.mjs";
import {enterCareer} from "./career.mjs";
import {randomEnhancement} from "./enh.mjs";
import {musterOut} from "./muster.mjs";
import {admit, afterTerm, gettingOut} from "./special-careers.mjs";
import {finish, requirement, serveTerm, CAREER_POOL} from "./lifepath.mjs";
import {run} from "./tape.mjs";

export {requirement, CAREER_POOL};

/** What the rules need beyond the dice: the lists in data/, with the careers by id. */
export const lifeContext = (tables, d) => ({...context(tables, d), careers: tables.careers, talents: tables.talents, stressors: tables.stressors});

const copy = value => JSON.parse(JSON.stringify(value));
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The steps. Each changes `ch` and returns what to tell the player (`msg`) and whether play begins (`play`). */
export const STEPS = {
  /** Roll the Attributes, Traits and origins of a new character. `args`: `{name, origin, rerollOnes}`. */
  new(ch, args, ctx, tables) {
    const made = generateCharacter({name: args.name, origin: args.origin, rerollOnes: args.rerollOnes, onStart: ctx.onStart}, tables, ctx.d);
    fillFeatures(made, backgroundsOf(tables.life), createNames(tables.names, ctx.d), ctx.d);
    finish(made);
    return {ch: made, msg: ""};
  },

  /** Attempt a career. `args`: `{id, guarantee, sub, assign, track}`. */
  enter(ch, args, ctx) {
    if ( args.id === "university" ) ch.age = Math.max(18, ch.age);
    const ok = enterCareer(ch, args.id, ctx, args);
    return {ch, msg: ok ? "" : `${ctx.careers[args.id].name} did not accept you.`};
  },

  /** Leave the career being served, mustering out. `args`: `{take, play}`. */
  out(ch, args, ctx) {
    const name = ch.career.name;
    musterOut(ch, ctx, args);
    // Leaving to play is the end of the life story: a save against Risk Profile says whether there is an Enhancement.
    if ( args.play && ctx.enh ) randomEnhancement(ch, ctx);
    finish(ch);
    return {ch, msg: `You have left ${name}.`, play: args.play};
  },

  /** Leave the career and attempt another. `args`: `{take, next}`. */
  move(ch, args, ctx) {
    const name = ch.career.name;
    musterOut(ch, ctx, {take: args.take});
    if ( ch.career ) return {ch};
    const entered = STEPS.enter(ch, args.next, ctx);
    finish(ch);
    return {ch, msg: ch.career ? entered.msg : `You have left ${name}. ${entered.msg}`};
  },

  /** Serve a term (or a year at University, or a stretch in prison). `args`: `{skill, col, take}`. */
  term(ch, args, ctx) {
    const name = ch.career.name, before = ch.careers.length;
    if ( ch.career.id === "university" && ch.career.stage && !admit(ch, ctx) ) return {ch, msg: "You were refused graduate admission."};
    serveTerm(ch, ctx, args);
    afterTerm(ch, ctx, args);
    // On The Streets the only way out is a Stroke of Luck.
    let luck = false;
    if ( ch.career && ch.career.id === "streets" && ch.career.terms && gettingOut(ch, ctx) ) {
      luck = true;
      musterOut(ch, ctx, args);
    }
    finish(ch);
    const gone = ch.careers.slice(before);
    const prison = gone.some(c => c.id === "incarceration"), fired = gone.some(c => c.fired);
    const msg = [
      fired ? `Your contract was terminated, and you are out of ${name}.` : luck ? "A Stroke of Luck got you out of The Streets." : "",
      prison ? `You went to prison and have been released${ch.career ? `, back to ${ch.career.name}` : ""}.` : ""
    ].filter(Boolean).join(" ");
    return {ch, msg};
  }
};

/**
 * Run one step against a tape, on a copy of the character (so a step that is not finished, or thrown away, changes nothing).
 * @param {object} tape       From tape.mjs.
 * @param {string} kind       A key of STEPS.
 * @param {object|null} character  The character before the step (null for `new`).
 * @param {object} args
 * @param {object} tables     The lists in data/.
 * @param {object} [o]        `{fill, auto, stopAfter}` as for `run` in tape.mjs.
 * @returns {{done: true, value: {ch: object, msg: string, play?: boolean}}|{need: object, partial: object|null}}  A step that
 *   stops for a die also gives the character as far as it got (`partial`), to show what the rolls so far have done.
 */
export function runStep(tape, kind, character, args, tables, o = {}) {
  let partial = null;
  const result = run(tape, d => {
    partial = character && copy(character);
    const ctx = lifeContext(tables, d);
    ctx.onStart = started => { partial = started; };
    return STEPS[kind](partial, args, ctx, tables);
  }, o);
  return result.done ? {done: true, value: result.value, used: result.used} : {need: result.need, partial, used: result.used};
}
export {ORIGINS};
