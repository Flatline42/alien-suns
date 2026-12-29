/**
 * Character generation as far as it goes: the name and Origin, the start (attributes, height, Traits, starting
 * skills) and the origins (home, family, childhood, starting Bonds). Careers and life events come later.
 */
import {ORIGINS, rollStart} from "./chargen.mjs";
import {backgroundsOf, createNames} from "./names.mjs";
import {rollOrigins} from "./origins.mjs";

/**
 * @param {object} p  `{name, origin, rerollOnes}`. With no name, one is made up (with the background it fits); with no
 *   Origin, one is picked.
 * @param {object} tables  `{skills, aliases, armor, traits, life, names}`: the lists in data/.
 * @param {function(number): number} d  One die.
 * @returns {object} The character, in the app's shape.
 */
export function generateCharacter(p, tables, d) {
  const names = createNames(tables.names, d);
  const own = p.name ? null : names.anyone(backgroundsOf(tables.life));
  const keys = Object.keys(ORIGINS);
  const origin = ORIGINS[p.origin] ? p.origin
    : keys[d(keys.length, "Origin", {options: keys.map(k => `${k} (${ORIGINS[k].text.split(". ")[0]})`)}) - 1];
  const {character, ctx, history, gained} = rollStart({...p, name: p.name || own.name, origin}, tables, d);
  if ( own ) {
    character.kin = own.eth;
    character.gender = own.gender;
  }
  // The Traits' skills are rolled first but written last, after the life story.
  rollOrigins(character, history.lines, ctx, tables.life, tables.names);
  history.lines.push(...gained);
  return character;
}
