/**
 * What a character looks like, filled in at the end of generation: background and gender if they are blank, hair
 * color and style, eyes, weight and a short description. Only what is blank is filled in, so anything the player
 * wrote stays. A port of the app's `features`, compared with it in tests/lifepath.oracle.test.mjs.
 *
 * A word listed twice is twice as likely to be rolled.
 */

const words = text => text.split(",");

const DARK_HAIR = words("Black,Black,Black,Dark brown");
const FAIR_HAIR = words("Light brown,Brown,Dark brown,Blond,Dark blond,Auburn,Red,Black");
const DARK_BROWN_HAIR = words("Black,Black,Dark brown,Dark brown,Brown");
const BROWN_EYES = words("Brown,Dark brown,Dark brown");

/**
 * Looks by background, in the order of the name lists (data/names.json): skin, hair color, eyes, and the texture of
 * the hair.
 */
const LOOKS = [
  [words("Fair,Light,Light,Tan,Light brown,Freckled"), FAIR_HAIR, words("Blue,Green,Hazel,Gray,Brown,Brown"), words("Straight,Wavy,Curly")],
  [words("Light brown,Medium brown,Brown,Dark brown,Deep brown"), DARK_HAIR, words("Brown,Dark brown,Dark brown,Hazel"), words("Coiled,Coiled,Curly")],
  [words("Light,Olive,Tan,Light brown,Brown"), DARK_BROWN_HAIR, words("Brown,Dark brown,Brown,Hazel,Green"), words("Straight,Wavy,Curly")],
  [words("Olive,Tan,Light brown,Brown"), DARK_BROWN_HAIR, words("Brown,Dark brown,Brown,Hazel,Green"), words("Wavy,Curly,Curly")],
  [words("Medium brown,Brown,Dark brown,Dark brown,Deep brown"), words("Black,Black,Black,Black,Dark brown"), BROWN_EYES, words("Coiled,Coiled,Curly")],
  [words("Fair,Light,Light,Tan"), DARK_HAIR, BROWN_EYES, words("Straight,Straight,Straight,Wavy")],
  [words("Tan,Light brown,Brown,Brown,Dark brown"), DARK_HAIR, words("Brown,Dark brown,Dark brown,Hazel"), words("Wavy,Wavy,Curly,Straight")],
  [words("Fair,Light,Tan,Light brown"), DARK_HAIR, BROWN_EYES, words("Straight,Straight,Straight,Wavy")],
  [words("Pale,Fair,Fair,Light"), FAIR_HAIR, words("Blue,Blue,Gray,Green,Hazel,Brown"), words("Straight,Straight,Wavy")],
  [words("Pale,Fair,Fair,Light,Freckled"), FAIR_HAIR, words("Blue,Green,Gray,Hazel,Brown,Brown"), words("Straight,Wavy,Curly")]
];

const LONG_HAIR = {
  Straight: words("shoulder length,long,long in a ponytail,long in one braid,chin length bob"),
  Wavy: words("shoulder length,long,long in a ponytail,tied back,chin length bob"),
  Curly: words("shoulder length,long,tied back,chin length,pinned up"),
  Coiled: words("box braids,cornrows,twists,rounded natural,locs")
};
const SHORT_HAIR = {
  Straight: words("cropped short,side part,brushed back,undercut,buzz cut"),
  Wavy: words("cropped short,side part,brushed back,undercut,medium length"),
  Curly: words("cropped short,short on the sides,medium length,buzz cut"),
  Coiled: words("buzz cut,short with a fade,short twists,locs,cornrows")
};
const FACES = words("Round,Oval,Square,Long,Narrow,Broad,Heart-shaped,Angular");
const MARKS = words("small scar on the chin,scar through one eyebrow,burn scar on one forearm,crooked nose,dimples,mole on one cheek,chipped front tooth,pierced ears,tattoo on one forearm,tattoo on the neck,birthmark on the neck,heavy eyebrows,deep-set eyes,wide-set eyes,crow's feet,calloused hands,gap between the front teeth,cleft chin,high cheekbones,strong jaw");

/** Kilograms above a healthy-looking index for each Origin: Deepwellers are heavy, Belters slight. */
const ORIGIN_BMI = {Deepweller: 4, Belter: -2.5, Stationer: -1};

const attribute = (character, name) => Number(character.attr[name]) || 0;

/** Build: the average of the four physical attributes, unless the character has one set by hand. */
const buildOf = character => character.buildFix ? Number(character.buildFix)
  : Math.round(["Strength", "Stamina", "Dexterity", "Agility"].reduce((sum, a) => sum + attribute(character, a), 0) / 4);

/**
 * Fill in what is still blank about how the character looks.
 * @param {object} character  In the app's shape (`name`, `age`, `gender`, `kin`, `height`, `weight`, `hair`, `style`,
 *   `eyes`, `look`, `origin`, `attr`).
 * @param {string[]} backgrounds  The backgrounds a name can have (see `backgroundsOf` in names.mjs).
 * @param {object} names  `createNames(...)`.
 * @param {function(number): number} d  One die.
 * @returns {object} The same character.
 */
export function fillFeatures(character, backgrounds, names, d) {
  const roll = sides => d(sides, "", {auto: true});
  const some = list => list[roll(list.length) - 1];

  names.settle(character, backgrounds);
  const [skin, hairColors, eyeColors, texture] = LOOKS[names.listNumber(character.kin)];
  const age = Number(character.age) || 18;
  const male = /^m/i.test(character.gender);
  const female = /^f/i.test(character.gender);
  const build = buildOf(character);
  const bald = male && age > 22 && roll(100) <= Math.min(35, age - 15);

  if ( !character.hair ) {
    character.hair = age > 38 && roll(100) <= (age - 38) * 3 ? (age > 60 && roll(2) === 1 ? "White" : "Gray") : some(hairColors);
  }
  if ( !character.style ) {
    const kind = some(texture);
    const long = female ? roll(10) <= 8 : male ? roll(10) <= 2 : roll(2) === 1;
    character.style = bald ? "Shaved head" : `${kind}, ${some((long ? LONG_HAIR : SHORT_HAIR)[kind])}`;
  }
  if ( !character.eyes ) character.eyes = some(eyeColors);

  // Kilograms from the height, the Origin and the Build, with some spread.
  if ( !(Number(character.weight) > 0) && Number(character.height) > 0 ) {
    const bmi = 17.5 + Math.max(10, Math.min(90, build)) * 0.07 + (male ? 1 : female ? 0 : 0.5)
      + (ORIGIN_BMI[character.origin.type] ?? 0) + roll(6) / 2;
    character.weight = Math.round(bmi * (character.height / 100) ** 2);
  }

  if ( !character.look ) {
    const known = Number(character.weight) > 0 && Number(character.height) > 0;
    const bmi = known ? character.weight / (character.height / 100) ** 2 : 22;
    const shape = bmi < 19 ? "thin" : bmi < 21.5 ? "lean" : bmi < 24.5 ? some(["average", "trim"]) : bmi < 27.5 ? some(["solid", "broad"]) : "heavyset";
    const tone = some(skin);
    const face = some(FACES).toLowerCase();
    const mark = some(MARKS.filter(x => age > 34 || x !== "crow's feet"));
    character.look = `${tone === "Freckled" ? "Freckled fair" : tone} skin, ${face} face, ${shape} build, ${mark}`;
  }
  return character;
}
