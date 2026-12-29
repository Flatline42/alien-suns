/**
 * Character generation, first part: Origin, attributes, height, Personality Traits and the skills everyone starts with.
 * Pure functions, no Foundry globals. Every die comes from `d(sides)` (1 to `sides`), so Foundry's dice or a test's can
 * be used. Compared with the web companion app in tests/chargen.oracle.test.mjs.
 *
 * The character is built in the app's own file shape (the one the importer reads), so what the wizard makes goes
 * through the same door as an imported character.
 */
import {createSkillResolver, nameKey, SURVIVAL_ENVIRONMENTS} from "./skill-names.mjs";
import {rollTogether} from "./tape.mjs";
import {rollText} from "./dice-text.mjs";
import {createFashion} from "./fashion.mjs";

/** The attributes in the order their dice are rolled. */
export const ATTRIBUTE_ORDER = [
  "Strength", "Stamina", "Dexterity", "Agility",
  "Intellect", "Recall", "General Education", "Intuition", "Conviction",
  "Empathy", "Risk Profile", "Composure", "Physical Looks", "Social Background",
  "Optical", "Auditory", "Smell/Taste", "Tactile"
];
const SENSES = ["Optical", "Auditory", "Smell/Taste", "Tactile"];

/**
 * Where a character comes from. `dice` gives the sides of the dice for the attributes that are not D10s (three dice
 * of that size, times three). `height` is the shortest, in cm; five D10s are added to it.
 */
export const ORIGINS = {
  Downweller: {text: "From a planet or moon, 0.05 to 1.5G. Average height.", dice: {}, height: 148},
  Deepweller: {text: "From a high gravity planet, 1.5 to 2.5G. Short and compact.", dice: {Strength: 12, Stamina: 6}, height: 125},
  Belter: {text: "Born in the belts. Very tall.", dice: {Strength: 6}, height: 171},
  Stationer: {text: "From a station. Slightly taller than average.", dice: {Strength: 8}, height: 156}
};

/**
 * Starting Funds by Social Background: the first row whose limit the score does not pass gives the amount, a negative
 * one being a debt. The amount is rolled as 1D10 times it.
 */
export const STARTING_FUNDS = [[40, -10000], [50, -1000], [55, 0], [70, 1000], [94, 10000], [Infinity, 100000]];

/** Roll the credits a character starts with (or owes), put them on the character, and say so in a history line. */
function rollStartingFunds(character, d) {
  const social = character.attr["Social Background"];
  const amount = STARTING_FUNDS.find(([limit]) => social <= limit)[1];
  const say = `Starting Funds: Social Background ${social}`;
  if ( !amount ) return `${say}, break even`;
  const word = amount < 0 ? "owe" : "gain";
  const formula = `1D10x${Math.abs(amount)}`;
  const value = rollText(formula, d, `Starting Funds (Social Background ${social}): credits you ${word}`);
  character[amount < 0 ? "debt" : "cash"] += value;
  return `${say}, ${word} ${formula}: ${value.toLocaleString("en-US")}cr`;
}

/** What an Origin looks like in a list: "Deepweller (Strength 3D12, Stamina 3D6)". */
export function originLabel(name) {
  const {dice} = ORIGINS[name];
  const odd = Object.entries(dice).map(([attribute, sides]) => `${attribute} 3D${sides}`);
  return odd.length ? `${name} (${odd.join(", ")})` : name;
}

export const attributeSides = origin => ATTRIBUTE_ORDER.map(a => ORIGINS[origin]?.dice[a] ?? 10);

/** The three Personality Traits are rolled one after another; each has its own name. */
export const TRAIT_ORDER = ["Primary", "Secondary", "Tertiary"];

/** Every character has these at 25%, and wears a shirt and trousers. */
export const AUTOMATIC_SKILLS = ["Brawling", "Literacy", "Mathematics", "Science", "Computers", "Cooking (Home)", "Personal Grooming", "Dress & Style"];
export const AUTOMATIC_CLOTHES = ["T-Shirt / Blouse", "Jeans"];
export const FIRST_LEVEL = 25;
export const SKILL_STEP = 10;

/** Height as the pages write it: "169cm | 5.5ft." */
export const heightText = cm => `${cm}cm | ${(cm / 30.48).toFixed(1)}ft.`;

/** A new character, as the app saves one. */
export function blankCharacter(name = "") {
  return {
    v: 1, name, attr: Object.fromEntries(ATTRIBUTE_ORDER.map(a => [a, 50])), skills: [], talents: [], items: [], ammo: {},
    spent: Object.fromEntries(ATTRIBUTE_ORDER.map(a => [a, 0])), regained: Object.fromEntries(ATTRIBUTE_ORDER.map(a => [a, 0])),
    traits: TRAIT_ORDER.map(() => ({n: "", t: ""})), origin: {}, history: [], age: 18, height: 0, stress: 0, heat: 0, fame: 0,
    conditions: [], addictions: [], hardened: [], bonds: [], people: [], mods: [], assets: [], careers: [], todo: [], cash: 0, debt: 0
  };
}

/** What the generator needs to know: the skill list, the aliases, the armor list and the traits table. */
export function context(tables, d) {
  // A choice is a die of as many sides as there are options; the wizard shows the options for the player to pick from.
  const choose = (list, label = "", describe = x => typeof x === "string" ? x : x?.name ?? x?.n ?? String(x)) => list[d(list.length, label, {options: list.map(describe)}) - 1];
  return {...tables, d, choose, resolve: createSkillResolver(tables.skills, tables.aliases, choose)};
}

/** An attribute's value, with Awareness as the average of the senses. */
const attribute = (character, name) => name === "Awareness"
  ? Math.round(SENSES.reduce((sum, a) => sum + (Number(character.attr[a]) || 0), 0) / 4)
  : Number(character.attr[name]) || 0;

/** The attribute a skill is best rolled with: of the ones it lists, the highest the character has. */
export function bestAttribute(character, skill) {
  const listed = (skill.a ?? []).filter(a => a !== "*");
  const options = listed.length ? listed : skill.a?.[0] === "*" ? ATTRIBUTE_ORDER : ["Intellect"];
  return options.reduce((best, a) => attribute(character, a) > attribute(character, best) ? a : best, options[0]);
}

/**
 * Give the character a skill, or raise it. A new skill starts at `first`; one already had goes up by `add`.
 * @returns {string|null}  What happened, as a line for the history; null when the name is not a skill.
 */
export function gainSkill(character, name, ctx, {first = FIRST_LEVEL, add = SKILL_STEP, focus: given, least = 0, env} = {}) {
  // A name is looked up; something already looked up (`{skill, focus, also}`) is used as it is.
  const found = typeof name === "string" ? ctx.resolve(name) : name;
  if ( !found?.skill ) return null;
  let focus = given || found.focus;
  if ( found.skill.n === "[Survival]" && !focus ) focus = env || ctx.choose(SURVIVAL_ENVIRONMENTS, "Survival: choose an environment");
  let skill = character.skills.find(s => s.n === found.skill.n && (!found.skill.sel || !focus || !s.f || nameKey(s.f) === nameKey(focus) || (s.fk && nameKey(s.fk) === nameKey(focus))));
  const was = skill ? skill.v : 0;
  if ( skill ) skill.v = Math.max(least, Math.min(100, skill.v + add));
  else {
    skill = {n: found.skill.n, v: first, a: bestAttribute(character, found.skill), c: found.skill.c};
    if ( focus ) skill.f = focus;
    else if ( found.skill.sel ) skill.f = "";
    if ( found.skill.enh ) skill.enh = 1;
    character.skills.push(skill);
  }
  if ( found.also ) gainSkill(character, {skill: found.also}, ctx, {first, add, least, env});
  return `${skill.n}${skill.f ? ` (${skill.f})` : ""} ${was ? `${was}% to ` : ""}${skill.v}%`;
}

/** Wear an item: armor is worn, anything else is carried. */
const wear = (item, on) => { item.stored = on ? 0 : 1; if ( item.armor ) item.worn = on ? 1 : 0; return item; };

/** An armor item from the armor list, in the app's shape. */
function armorItem(entry, condition) {
  return {
    name: entry.n, qty: 1, q: "Standard", c: condition, mass: entry.mass ?? 0, price: entry.price ?? 0, d: entry.d ?? "", mech: entry.mech ?? "",
    size: entry.size ?? "", avail: entry.avail ?? "",
    armor: {cl: entry.cl, ar: [...entry.ar], dmg: [0, 0, 0, 0, 0, 0, 0], th: entry.th, co: entry.co, ra: entry.ra, bulk: entry.bulk, rd: {ra: 0, th: 0, co: 0}},
    ...(entry.pow ? {pow: entry.pow, powMax: entry.pow} : {}), ...(entry.air ? {air: entry.air, airMax: entry.air} : {})
  };
}

/** The skills everyone has, and a shirt and trousers. */
function basics(character, ctx) {
  for ( const name of AUTOMATIC_SKILLS ) if ( !character.skills.some(s => s.n === name) ) gainSkill(character, name, ctx);
  // Cooking is a Social skill on the sheet.
  const cooking = character.skills.find(s => s.n === "Cooking (Home)");
  if ( cooking ) cooking.a = "Social Background";
  const fashion = createFashion(ctx.d);
  const tierOf = item => ({0: 0, I: 1}[ctx.armor.find(a => a.n === item.name)?.was || item.armor.cl] ?? 9);
  const hasClothes = character.items.some(i => i.armor && tierOf(i) < 2);
  if ( !hasClothes ) {
    for ( const name of AUTOMATIC_CLOTHES ) {
      const entry = ctx.armor.find(a => a.n === name);
      if ( entry ) character.items.push(fashion.tint(wear(armorItem(entry, "Used"), true), character.kin));
    }
  }
  character.basics = 1;
}

/**
 * Roll a new character's start: attributes, height, Personality Traits, the skills everyone has and what the Traits
 * give. Each attribute is three dice (D10 unless the Origin says otherwise) added and multiplied by three.
 * Returns the character with the history lines the Traits' skills are still to be added to (`gained`), because the
 * life story that follows is written in between.
 * @param {object} p
 * @param {string} p.name
 * @param {string} p.origin          A key of ORIGINS.
 * @param {string} [p.kin]            The background of a made-up name, and `p.gender` its gender.
 * @param {boolean} [p.rerollOnes]   A die that shows 1 is rolled again (the app's default).
 * @param {object} tables            `{skills, aliases, armor, traits}`: the lists in data/.
 * @param {function(number): number} d  One die.
 */
export function rollStart({name, origin, rerollOnes = true, onStart = null, kin = "", gender = ""}, tables, d) {
  const ctx = context(tables, d);
  const character = blankCharacter(name);
  // A made-up person's background and gender are known from the start: the starting clothes are colored to fit.
  if ( kin ) character.kin = kin;
  if ( gender ) character.gender = gender;
  character.origin.type = origin;
  character.belter = origin === "Belter";
  // The wizard shows the character as it is filled in, so it is handed over as soon as there is one.
  if ( onStart ) onStart(character);

  const sides = attributeSides(origin);
  // Each attribute is three dice, added and multiplied by three. When the player rolls, all of them are asked for on one
  // screen (and a die that shows 1 is not allowed, if ones are rolled again).
  const attributeLabel = (name, i) => `${name}${sides[i] === 10 ? "" : ` 3D${sides[i]}`}`;
  const together = d.together ? d.together(ATTRIBUTE_ORDER.flatMap((name, i) => [0, 1, 2].map(() => ({sides: sides[i], label: attributeLabel(name, i), info: {min: rerollOnes ? 2 : 1, x3: 1, heading: "Attributes"}})))) : null;
  ATTRIBUTE_ORDER.forEach((attributeName, i) => {
    let total = 0;
    for ( let n = 0; n < 3; n++ ) {
      let die = together ? together[i * 3 + n] : d(sides[i]);
      while ( rerollOnes && die === 1 ) die = d(sides[i], `${attributeName}: a 1 is rolled again`);
      total += die;
    }
    character.attr[attributeName] = total * 3;
  });
  character.age = 16;

  const funds = rollStartingFunds(character, d);

  const shortest = ORIGINS[origin].height;
  const heights = rollTogether(d, Array.from({length: 5}, () => ({sides: 10, label: "Height in cm", info: {mod: shortest}})), "Height");
  character.height = shortest + heights.reduce((a, b) => a + b, 0);

  basics(character, ctx);

  // Three different Traits: a repeat is rolled again.
  const traitTable = tables.traits.map((t, i) => [i + 1, i + 1, `${t[0]}. ${t[1]}`]);
  const rolls = rollTogether(d, TRAIT_ORDER.map(order => ({sides: 100, label: `${order} Trait`, info: {table: traitTable}})), "Personality Traits");
  for ( let i = 1; i < 3; i++ ) while ( rolls.indexOf(rolls[i]) < i ) rolls[i] = d(100, `${TRAIT_ORDER[i]} Trait again: you already have ${tables.traits[rolls[i] - 1][0]}`, {table: traitTable});
  const traits = rolls.map(roll => tables.traits[roll - 1]);
  character.traits = traits.map(([n, text, effect]) => ({n, t: `${text} ${effect}`}));

  const lines = [
    `Origin: ${origin}. ${ORIGINS[origin].text}`, funds, `Height: ${heightText(character.height)}`,
    ...traits.map(([n, text], i) => `${TRAIT_ORDER[i]} Trait: ${n}. ${text}`)
  ];
  const gained = [];
  for ( const [traitName, , effect] of traits ) {
    // "Gain Fast Talk;" or "Gain Dance, Oratory or Teach": a skill, or a choice of them.
    for ( const m of effect.matchAll(/Gain ([^;]+)/g) ) {
      const named = m[1].replace(/\s*\((?:player's choice|as suits[^)]*)\)/i, "").replace(/, as suits.*$/, "");
      const options = named.split(/,\s*| or /).filter(x => ctx.resolve(x));
      if ( options.length ) gained.push(gainSkill(character, ctx.choose(options, `Trait: ${traitName}. Choose a skill`), ctx));
    }
    // "+5 Intuition": a lasting bonus to an attribute (Awareness goes to all four senses).
    const bonus = /^([+-]\d+) (Intuition|Intellect|Conviction|Awareness)\b/.exec(effect);
    if ( bonus ) {
      for ( const a of bonus[2] === "Awareness" ? SENSES : [bonus[2]] ) character.attr[a] += Number(bonus[1]);
      gained.push(`${bonus[2]} ${bonus[1]}`);
    }
  }
  const history = {t: "Origins", age: "0-16", lines};
  character.history.push(history);
  return {character, ctx, history, gained: gained.filter(Boolean)};
}

/** The start of a character with no life story yet: attributes, height, Traits and starting skills. */
export function startCharacter(options, tables, d) {
  const {character, history, gained} = rollStart(options, tables, d);
  history.lines.push(...gained);
  return character;
}
