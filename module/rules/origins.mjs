/**
 * Character generation, second part: where the character comes from. Home region, settlement and world, who raised
 * them, how the family fared, what happened to the parents, childhood, siblings, and how many Bonds to start with.
 * Pure functions, no Foundry globals; dice come from `d(sides)`. Compared with the web companion app in
 * tests/origins.oracle.test.mjs.
 *
 * Not done yet: rolling the starting Bonds themselves (they need people with names, ages and standing). The number
 * of Bonds is worked out and left on the character's `todo` list.
 */
import {normalize} from "./skill-names.mjs";
import {gainSkill} from "./chargen.mjs";
import {applyEffect, rollText} from "./effects.mjs";

/** The table names in data/reference/life.json. */
const REGION = "roll|region|what it was like|settlement dm";
const SETTLEMENT = "roll|settlement|what it was like|skill";
const WORLD = "roll|world|environment|skill";
const RAISED = "roll|who raised you|family bonds";
const FORTUNES = "roll|family fortunes|what happened|effect";
const PARENTS = "roll|what happened";
const CHILDHOOD = "roll|childhood|skill";
const SIBLINGS = "roll|siblings";

/** A result range as the tables write it: "5-6", "7", "10+". */
function range(text) {
  const s = normalize(text).replace(/\s*[|:].*$/, "");
  let m;
  if ( (m = /^(\d+)\s*-\s*(\d+)$/.exec(s)) ) return [Number(m[1]), Number(m[2])];
  if ( (m = /^(\d+)\s*\+$/.exec(s)) || (m = /^(\d+) or (?:more|higher)$/i.exec(s)) ) return [Number(m[1]), 99];
  if ( (m = /^(\d+)-$/.exec(s)) ) return [-99, Number(m[1])];
  if ( (m = /^(\d+)$/.exec(s)) ) return [Number(m[1]), Number(m[1])];
  return null;
}

/** The rows of a life table: `{lo, hi, c: [the other cells]}`. */
const rows = (life, name, index = 0) => life[name][index].r.map(r => {
  const [lo, hi] = range(r[0]) ?? [0, 0];
  return {lo, hi, c: r.slice(1)};
});

/** The row a roll falls in (the last one if none does). */
const rowFor = (table, roll) => table.find(r => roll >= r.lo && roll <= r.hi) ?? table.at(-1);

const signed = n => (n >= 0 ? "+" : "") + n;

/** Which parent, and how old the character was, when a parent died or was lost. */
const WHICH_PARENT = [[3, "Your mother"], [6, "Your father"], [10, "Both of them"]];
const DEAD = /^(?:Killed|Died) in /;

/** What siblings feel about the character, by a D10. */
const FEELINGS = [[2, "can not stand you"], [4, "does not get on with you"], [6, "rarely speaks to you"], [8, "gets on with you"], [10, "would do anything for you"]];

/** The number of starting Bonds: as many as the character's Empathy allows, from family and others. */
export function startingBonds(empathy, familyBonds) {
  const other = empathy >= 75 ? 2 : empathy >= 50 ? 1 : 0;
  return Math.min(Math.floor(empathy / 10), familyBonds + other);
}

/**
 * Roll the home, family and childhood, and add what they bring to the character and the history.
 * @param {object} character   From rollStart().
 * @param {string[]} lines     The history lines to add to.
 * @param {object} ctx         From context() in chargen.mjs.
 * @param {object} life        data/reference/life.json.
 */
export function rollOrigins(character, lines, ctx, life) {
  const {d} = ctx;
  const origin = character.origin;
  // Belters and Stationers grew up in a station or belt habitat; the Region is all they roll.
  const station = character.belter || origin.type === "Stationer";

  // Region, Settlement and World are rolled together. The Region sets a modifier for the Settlement.
  const regions = rows(life, REGION), settlements = rows(life, SETTLEMENT), worlds = rows(life, WORLD);
  const dice = [d(10)];
  if ( !station ) dice.push(d(10), d(10));
  const region = rowFor(regions, dice[0]).c;
  const shift = parseInt(normalize(region[2])) || 0;
  const clamp = n => Math.max(1, Math.min(10, n + shift));
  origin.region = region[0];
  lines.push(`Home Region: ${region[0]}. ${region[1]}`);

  let settlementRoll = station ? 3 : clamp(dice[1]);
  // A station is not where a planet-born character grew up: roll again.
  while ( !station && settlementRoll === 3 ) settlementRoll = clamp(d(10));
  const settlement = rowFor(settlements, settlementRoll).c;
  const world = rowFor(worlds, station ? 1 : dice[2]).c;
  origin.settlement = settlement[0];
  origin.world = station ? "Station or belt habitat" : world[0].split(".")[0];
  origin.env = world[1];
  lines.push(`Home Settlement${shift && !station ? ` (${signed(shift)} from the Region)` : ""}: ${origin.settlement}. ${settlement[1]}`);
  if ( !station ) lines.push(`Home World: ${world[0]}`);
  for ( const line of [
    gainSkill(character, "Local Expert", ctx, {focus: "home settlement"}), gainSkill(character, settlement[2], ctx), gainSkill(character, world[2], ctx)
  ] ) if ( line ) lines.push(line);
  if ( character.belter ) { gainSkill(character, "Vacc Suit", ctx); gainSkill(character, "Zero G Adaptation", ctx); }

  // Who raised the character, and how many Bonds that gives.
  const raised = rowFor(rows(life, RAISED), d(10)).c;
  origin.raised = raised[0];
  const familyBonds = Number(raised[1]);
  lines.push(`Raised by: ${raised[0]} Family Bonds: ${familyBonds}`);

  // How the family fared.
  const fortune = rowFor(rows(life, FORTUNES), d(10)).c;
  lines.push(`Family Standing: ${fortune[0]}. ${fortune[1]}`);
  if ( !/^None/.test(fortune[2]) ) {
    const effect = fortune[2].replace(/Gain one Corporate Contact you.*$/, "Gain one Corporate Contact: the account manager.");
    lines.push(...applyEffect(character, effect, ctx, "Family"));
  }

  // The parents, if the character was raised with family bonds.
  if ( familyBonds ) {
    if ( d(10) <= 4 ) {
      const happened = rowFor(rows(life, PARENTS, 0), d(10)).c[0];
      lines.push(`Parents: ${happened}`);
      if ( DEAD.test(happened) ) {
        const who = d(10), age = d(10) + 5;
        origin.parents = {who: who <= 3 ? ["Mother"] : who <= 6 ? ["Father"] : ["Mother", "Father"], age, how: happened};
        lines.push(`${WHICH_PARENT.find(x => who <= x[0])[1]}, when you were ${age}`);
      }
    } else lines.push("Parents: alive, as far as you know.");
  }

  // Childhood.
  const childhood = rowFor(rows(life, CHILDHOOD), d(10)).c;
  lines.push(`Childhood: ${childhood[0]}`);
  const childhoodSkill = gainSkill(character, childhood[1], ctx);
  if ( childhoodSkill ) lines.push(childhoodSkill);

  // Siblings.
  const siblingsText = rowFor(rows(life, SIBLINGS), d(10)).c[0];
  const count = /1D6/.test(siblingsText) ? rollText("1D6+2", d) : ({None: 0, One: 1, Two: 2, Three: 3})[siblingsText.replace(".", "")] || 0;
  origin.siblings = [];
  if ( !count ) lines.push("Siblings: none");
  else {
    lines.push(`Siblings: ${count}`);
    // Each sibling is older or younger, and feels some way about the character.
    const rolls = [];
    for ( let i = 0; i < count; i++ ) rolls.push(d(10), d(10));
    for ( let i = 0; i < count; i++ ) {
      const text = `${rolls[2 * i] <= 5 ? "older" : "younger"}, ${FEELINGS.find(x => rolls[2 * i + 1] <= x[0])[1]}`;
      origin.siblings.push(text);
      lines.push(`Sibling ${i + 1}: ${text}`);
    }
  }

  // Starting Bonds.
  const bonds = startingBonds(character.attr.Empathy, familyBonds);
  lines.push(`Starting Bonds: ${bonds}`);
  if ( bonds ) (character.todo ??= []).push({from: "Origins", text: `Roll ${bonds} starting Bonds (${Math.min(bonds, familyBonds)} from family).`});
}
