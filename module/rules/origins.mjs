/**
 * Character generation, second part: where the character comes from. Home region, settlement and world, who raised
 * them, how the family fared, what happened to the parents, childhood, siblings, and how many Bonds to start with.
 * Pure functions, no Foundry globals; dice come from `d(sides)`. Compared with the web companion app in
 * tests/origins.oracle.test.mjs.
 *
 * The starting Bonds are rolled when the name lists are given; without them the number is left on the `todo` list.
 */
import {normalize} from "./skill-names.mjs";
import {gainSkill} from "./chargen.mjs";
import {applyEffect, rollText} from "./effects.mjs";
import {backgroundsOf, createNames, HALF_SIBLING_NOTE} from "./names.mjs";
import {rollTogether, tableOfRows} from "./prompts.mjs";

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
export const rows = (life, name, index = 0) => life[name][index].r.map(r => {
  const [lo, hi] = range(r[0]) ?? [0, 0];
  return {lo, hi, c: r.slice(1)};
});

/** Roll a D10 against a life table, with the table shown to the player; returns the row. */
const rollRow = (d, life, name, label, index = 0, info = {}) => {
  const list = rows(life, name, index);
  return rowFor(list, d(10, label, {table: tableOfRows(list), ...info}));
};

/** The row a roll falls in (the last one if none does). */
export const rowFor = (table, roll) => table.find(r => roll >= r.lo && roll <= r.hi) ?? table.at(-1);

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

const FAMILY_BOND = "roll|family bond|roll|other bond";
const WHERE = "roll|where";
const STANDING = "roll|standing|what it means|bond score dm";

/** Starting Bonds are rolled for someone of 16 to 18: a result that needs an older person becomes a friend or relative. */
const YOUNGER = [
  [/husband, wife/i, "A cousin"], [/son or daughter/i, "A godparent, or an old friend of the family"], [/partner or former partner/i, "A best friend"],
  [/worked or served/i, "A friend from school or your first job"], [/teacher or mentor/i, "A teacher, coach or mentor"]
];
const forYoung = who => (YOUNGER.find(x => x[0].test(who)) ?? [0, who])[1];

/** A parent who died is still a Bond: they are marked as lost, when the character was the age the parents were lost. */
function mourn(character, bond) {
  const parents = character.origin.parents;
  if ( !parents || bond.gone || !(parents.who.includes(bond.who) || (bond.who === "Parent" && parents.who.length > 1)) ) return "";
  bond.gone = {state: "Deceased", term: "Childhood", age: parents.age, slept: 0, how: parents.how};
  return `Deceased, when you were ${parents.age}`;
}

/** The second parent is the other one, a third is a step-parent, and after that an aunt or uncle, so no result needs a reroll. */
function parentFor(character) {
  const parents = character.bonds.filter(b => /mother or father|other parent/i.test(b.raw || ""));
  const one = parents.find(b => /^(mother|father|parent)$/i.test(b.who));
  if ( !parents.length ) return "Mother or father";
  if ( parents.length === 1 ) return one.who === "Mother" ? "Father" : one.who === "Father" ? "Mother" : "Mother or father";
  return parents.length === 2 ? "A step-parent" : "An aunt or uncle";
}

/**
 * Roll one starting Bond: who they are, where they are now and where things stand, then a name and a relationship.
 * Adds to `character.bonds`; returns the line for the history. A `given` `who`, `where` or `st` (standing, as the
 * table row) is used instead of a roll.
 */
export function rollBond(character, family, ctx, names, life, given = {}) {
  const {d} = ctx;
  const backgrounds = backgroundsOf(life);
  // The Family Bond and Other Bond columns of one table: who they are, with equal neighbours joined.
  const table = life[FAMILY_BOND][0].r.map(r => {
    const [lo, hi] = range(family ? r[0] : r[2]) ?? [0, 0];
    return [lo, hi, forYoung(family ? r[1] : r[3])];
  }).reduce((list, row) => {
    const last = list.at(-1);
    if ( last && last[2] === row[2] && last[1] + 1 === row[0] ) last[1] = row[1];
    else list.push(row);
    return list;
  }, []);
  const find = roll => (table.find(row => roll >= row[0] && roll <= row[1]) ?? table[0])[2];

  const whereRows = rows(life, WHERE), standingRows = rows(life, STANDING);
  const asked = [];
  if ( !given.who ) asked.push({sides: 10, label: "Who they are", info: {table: table.map(r => [r[0], r[1], r[2]])}});
  if ( !given.where ) asked.push({sides: 10, label: "Where they are now", info: {table: tableOfRows(whereRows)}});
  if ( !given.st ) asked.push({sides: 10, label: "How things stand", info: {table: tableOfRows(standingRows)}});
  const got = rollTogether(d, asked, given.heading || "Bond").reverse();
  const rolls = [given.who ? null : got.pop(), given.where ? null : got.pop(), given.st ? null : got.pop()];
  let who = given.who || find(rolls[0]);
  const where = given.where || rowFor(rows(life, WHERE), rolls[1]).c[0];
  const standing = given.st || rowFor(rows(life, STANDING), rolls[2]).c;
  const raw = who;
  if ( !given.who && /mother or father|other parent/i.test(who) ) who = parentFor(character);

  const empathy = character.attr.Empathy;
  const score = Math.min(empathy, Math.max(1, Math.floor(empathy / 2) + (parseInt(normalize(standing[2] || "0")) || 0)));
  const siblings = character.origin.siblings;
  // A brother or sister beyond the siblings the character has is a half-sibling.
  const half = /brother or sister/i.test(who) && siblings
    && character.bonds.filter(b => /brother or sister/i.test(b.raw) && !b.half).length >= siblings.length;
  const make = () => names.relative(character, half ? "Half-sibling" : who, backgrounds);
  const taken = character.bonds.map(b => b.name);
  let person = make();
  for ( let i = 0; i < 20 && taken.includes(person.name); i++ ) person = make();

  const note = half ? HALF_SIBLING_NOTE : "";
  const bond = {
    name: person.name, who: person.rel, raw, note, ...(half ? {half: 1} : {}),
    known: {name: person.name, gender: person.gender, eth: person.eth}, where, standing: standing[0], score
  };
  character.bonds.push(bond);
  const mourned = mourn(character, bond);
  return `Bond: ${bond.name}, ${bond.who[0].toLowerCase()}${bond.who.slice(1)}. ${note ? `${note} ` : ""}${mourned || where.replace(/\.$/, "")}. ${standing[0]}, Score ${score}`;
}

/**
 * Roll the home, family and childhood, and add what they bring to the character and the history.
 * @param {object} character   From rollStart().
 * @param {string[]} lines     The history lines to add to.
 * @param {object} ctx         From context() in chargen.mjs.
 * @param {object} life        data/reference/life.json.
 */
export function rollOrigins(character, lines, ctx, life, pools = null) {
  const {d} = ctx;
  const origin = character.origin;
  // Belters and Stationers grew up in a station or belt habitat; the Region is all they roll.
  const station = character.belter || origin.type === "Stationer";

  // Region, Settlement and World are rolled together. The Region sets a modifier for the Settlement.
  const regions = rows(life, REGION), settlements = rows(life, SETTLEMENT), worlds = rows(life, WORLD);
  const shiftOf = roll => parseInt(normalize(rowFor(regions, roll).c[2])) || 0;
  const items = [{sides: 10, label: "Home Region", info: {table: tableOfRows(regions)}}];
  if ( !station ) {
    items.push({sides: 10, label: "Home Settlement, with the Region DM", info: {table: tableOfRows(settlements), mod: totals => totals[0] ? shiftOf(totals[0]) : 0}});
    items.push({sides: 10, label: "Home World", info: {table: tableOfRows(worlds)}});
  }
  const dice = rollTogether(d, items, "Where you are from");
  const region = rowFor(regions, dice[0]).c;
  const shift = parseInt(normalize(region[2])) || 0;
  const clamp = n => Math.max(1, Math.min(10, n + shift));
  origin.region = region[0];
  lines.push(`Home Region: ${region[0]}. ${region[1]}`);

  let settlementRoll = station ? 3 : clamp(dice[1]);
  // A station is not where a planet-born character grew up: roll again.
  while ( !station && settlementRoll === 3 ) {
    settlementRoll = clamp(d(10, `Home Settlement again. That was a station, and a ${origin.type} is from a planet or moon`, {table: tableOfRows(settlements), mod: shift}));
  }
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
  const raised = rollRow(d, life, RAISED, "Who raised you").c;
  origin.raised = raised[0];
  const familyBonds = Number(raised[1]);
  lines.push(`Raised by: ${raised[0]} Family Bonds: ${familyBonds}`);

  // How the family fared.
  const fortune = rollRow(d, life, FORTUNES, "Family fortunes").c;
  lines.push(`Family Standing: ${fortune[0]}. ${fortune[1]}`);
  if ( !/^None/.test(fortune[2]) ) {
    const effect = fortune[2].replace(/Gain one Corporate Contact you.*$/, "Gain one Corporate Contact: the account manager.");
    lines.push(...applyEffect(character, effect, ctx, "Family"));
  }

  // The parents, if the character was raised with family bonds.
  if ( familyBonds ) {
    if ( d(10, "Parents: 1-4 something happened, 5-10 alive as far as you know") <= 4 ) {
      const happened = rollRow(d, life, PARENTS, "What happened to your parents", 0).c[0];
      lines.push(`Parents: ${happened}`);
      if ( DEAD.test(happened) ) {
        const [who, years] = rollTogether(d, [
          {sides: 10, label: "Which parent it was", info: {table: [[1, 3, "Your mother"], [4, 6, "Your father"], [7, 10, "Both of them"]]}},
          {sides: 10, label: "Your age when it happened", info: {mod: 5}}
        ], "What happened to your parents");
        const age = years + 5;
        origin.parents = {who: who <= 3 ? ["Mother"] : who <= 6 ? ["Father"] : ["Mother", "Father"], age, how: happened};
        lines.push(`${WHICH_PARENT.find(x => who <= x[0])[1]}, when you were ${age}`);
      }
    } else lines.push("Parents: alive, as far as you know.");
  }

  // Childhood.
  const childhood = rollRow(d, life, CHILDHOOD, "Childhood").c;
  lines.push(`Childhood: ${childhood[0]}`);
  const childhoodSkill = gainSkill(character, childhood[1], ctx);
  if ( childhoodSkill ) lines.push(childhoodSkill);

  // Siblings.
  const siblingsText = rollRow(d, life, SIBLINGS, "Siblings").c[0];
  const count = /1D6/.test(siblingsText) ? rollText("1D6+2", d) : ({None: 0, One: 1, Two: 2, Three: 3})[siblingsText.replace(".", "")] || 0;
  origin.siblings = [];
  if ( !count ) lines.push("Siblings: none");
  else {
    lines.push(`Siblings: ${count}`);
    // Each sibling is older or younger, and feels some way about the character.
    const rolls = [];
    const feelings = FEELINGS.map(([hi, text], i) => [i ? FEELINGS[i - 1][0] + 1 : 1, hi, text]);
    const items = [];
    for ( let i = 1; i <= count; i++ ) items.push({sides: 10, label: `Sibling ${i}: age`, info: {table: [[1, 5, "older"], [6, 10, "younger"]]}}, {sides: 10, label: `Sibling ${i}: feelings`, info: {table: feelings}});
    rolls.push(...rollTogether(d, items, "Your siblings"));
    for ( let i = 0; i < count; i++ ) {
      const text = `${rolls[2 * i] <= 5 ? "older" : "younger"}, ${FEELINGS.find(x => rolls[2 * i + 1] <= x[0])[1]}`;
      origin.siblings.push(text);
      lines.push(`Sibling ${i + 1}: ${text}`);
    }
  }

  // Starting Bonds.
  const bonds = startingBonds(character.attr.Empathy, familyBonds);
  lines.push(`Starting Bonds: ${bonds}`);
  if ( pools ) {
    const names = createNames(pools, d);
    for ( let i = 0; i < bonds; i++ ) lines.push(rollBond(character, i < familyBonds, ctx, names, life, {heading: `Bond ${i + 1} of ${bonds}, ${i < familyBonds ? "Family Bond" : "Other Bond"}`}));
  } else if ( bonds ) (character.todo ??= []).push({from: "Origins", text: `Roll ${bonds} starting Bonds (${Math.min(bonds, familyBonds)} from family).`});
}
