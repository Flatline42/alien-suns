/**
 * A whole life story: University if the character goes, then the careers one after another, each a run of terms ending
 * in Mustering Out. A port of the app's `all`, `join`, `requirement` and `finish`, with the pieces from term.mjs,
 * term-end.mjs, muster.mjs and special-careers.mjs.
 *
 * A character is in the app's file shape. `ctx` is `context()` from chargen.mjs plus `careers`, `talents`, `stressors`
 * and the other lists in data/. Checked against the app with the same dice in tests/lifepath.oracle.test.mjs.
 */
import {enterCareer, college} from "./career.mjs";
import {runTerm} from "./term.mjs";
import {randomEnhancement} from "./enh.mjs";
import {finishTerm} from "./term-end.mjs";
import {musterOut} from "./muster.mjs";
import {backgroundsOf, createNames} from "./names.mjs";
import {fillFeatures} from "./features.mjs";
import {studyTerm, admit, serveStretch, afterTerm, gettingOut} from "./special-careers.mjs";

/** The careers a character can be sent into at random. */
export const CAREER_POOL = ["academics", "belters", "intelligence", "marines", "navy", "peacekeepers", "recon", "colonials", "corporate", "criminals",
  "enforcement", "entertainment", "expeditionists", "government", "medical", "planetary", "service", "smugglers", "spacers"];

/** Why a character cannot take a career up just yet, or an empty string. */
export function requirement(ch, id) {
  if ( id === "corporate" && !college(ch) && ch.attr["Social Background"] < 75 ) return "needs a Bachelor's Degree or Social Background 75+";
  if ( id === "streets" && ch.outTried && ch.outTried < 3 ) return "three other Recruitment attempts first";
  return "";
}

/** Serve one term of whatever career the character is in. */
export function serveTerm(ch, ctx, o = {}) {
  const id = ch.career.id;
  if ( id === "incarceration" ) return serveStretch(ch, ctx);
  if ( id === "university" ) return studyTerm(ch, ctx);
  const term = runTerm(ch, ctx, o);
  return finishTerm(ch, term, o);
}

/**
 * Take up a career and serve its terms, then muster out.
 * @param {object} p  `{id, terms, guarantee, sub, assign, track, col}`: with no `id`, one is picked at random. `col` is the skill table chosen for this career's terms (it takes the place of `o.col`). `guarantee`
 *   (default true when an `id` is given) skips a refusal at Recruitment.
 * @param {object} [o]  Choices for the terms: `{col, skill, ocs, take}`.
 */
export function joinCareer(ch, ctx, p = {}, choices = {}) {
  const {d} = ctx;
  const o = p.col != null ? {...choices, col: p.col} : choices;
  const some = list => list[d(list.length, "", {auto: true}) - 1];
  const open = except => CAREER_POOL.filter(x => x !== except && !requirement(ch, x) && !ch.careers.some(y => y.id === x));
  let id = p.id || (ch.belter && !ch.careers.some(x => x.id !== "university") && d(10, "", {auto: true}) <= 6 ? "belters" : some(open()));
  let ok = false;
  const guarantee = p.id ? p.guarantee !== false : false;
  if ( ch.sponsor && !p.id && !ch.sponsorDone ) {
    ok = enterCareer(ch, "corporate", ctx, {sponsor: 1});
    ch.sponsorDone = 1;
  } else if ( ch.sponsor && id === "corporate" && !ch.sponsorDone ) {
    ch.sponsorDone = 1;
    ok = enterCareer(ch, id, ctx, {...p, sponsor: 1});
  } else ok = enterCareer(ch, id, ctx, {...p, guarantee});
  // Refused: try three others, and then the street.
  for ( let i = 0; !ok && i < 3; i++ ) {
    id = some(open(id));
    ok = enterCareer(ch, id, ctx, {});
  }
  if ( !ok ) {
    ch.outTried = 9;
    enterCareer(ch, "streets", ctx, {});
  }

  const terms = p.terms || 1 + Math.min(4, Math.floor(d(100, "", {auto: true}) / 28));
  for ( let i = 0; i < terms && ch.career; i++ ) {
    if ( ch.career.id === "streets" ) {
      serveTerm(ch, ctx, o);
      if ( !afterTerm(ch, ctx, o) ) break;
      if ( ch.career.id === "streets" && gettingOut(ch, ctx) ) break;
      continue;
    }
    serveTerm(ch, ctx, o);
    afterTerm(ch, ctx, o);
    if ( ch.age > 74 ) break;
  }
  if ( ch.career ) musterOut(ch, ctx, o);
}

/** The last touches: no blank assets, Stress within 0-100, skill levels whole and within 1-100. */
export function finish(ch) {
  ch.assets = ch.assets.filter(a => a.n);
  ch.stress = Math.max(0, Math.min(100, ch.stress));
  for ( const s of ch.skills ) s.v = Math.max(1, Math.min(100, Math.round(s.v)));
}

/**
 * Live the character's life: University (if they go), then each career in the plan.
 * @param {object} o  `{careers: [{id, terms...}], university: true|false|undefined, studies}` and the term choices
 *   (`col`, `skill`, `ocs`, `take`). With no plan, one career is picked at random. `university` undefined is rolled.
 */
export function livePath(ch, ctx, o = {}) {
  const {d} = ctx;
  const plan = o.careers && o.careers.length ? o.careers.slice() : [{id: ""}];
  if ( o.university || (o.university !== false && d(100, "", {auto: true}) <= (ch.attr["General Education"] >= 60 ? 45 : 15)) ) {
    ch.age = 18;
    if ( enterCareer(ch, "university", ctx, {guarantee: o.university === true}) ) {
      ch.adult = 1;
      const years = o.studies || (d(10, "", {auto: true}) <= 7 ? 1 : 2);
      for ( let i = 0; i < years && ch.career && ch.career.id === "university"; i++ ) {
        if ( i && !admit(ch, ctx) ) break;
        serveTerm(ch, ctx, o);
        if ( ch.career.jail ) { afterTerm(ch, ctx); break; }
        if ( ch.career.stopped ) break;
      }
      if ( ch.career && ch.career.id === "university" ) musterOut(ch, ctx, o);
    }
  }
  for ( const p of plan ) joinCareer(ch, ctx, p, o);
  if ( o.enh !== false && ctx.enh ) randomEnhancement(ch, ctx);
  finish(ch);
  return fillFeatures(ch, backgroundsOf(ctx.life), createNames(ctx.names, d), d);
}
