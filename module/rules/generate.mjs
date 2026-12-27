/**
 * Character generation as far as it goes: the start (attributes, height, Traits, starting skills) and the origins
 * (home, family, childhood). Careers and life events come later.
 */
import {rollStart} from "./chargen.mjs";
import {rollOrigins} from "./origins.mjs";

/**
 * @param {object} p  `{name, origin, rerollOnes}` as for rollStart().
 * @param {object} tables  `{skills, aliases, armor, traits, life}`: the lists in data/.
 * @param {function(number): number} d  One die.
 * @returns {object} The character, in the app's shape.
 */
export function generateCharacter(p, tables, d) {
  const {character, ctx, history, gained} = rollStart(p, tables, d);
  // The Traits' skills are rolled first but written last, after the life story.
  rollOrigins(character, history.lines, ctx, tables.life);
  history.lines.push(...gained);
  return character;
}
