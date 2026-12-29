/**
 * Colors and patterns for clothing a character is handed: "Charcoal Corporate Business Attire, tartan trim". These are
 * descriptions rather than rule rolls, but they use the same dice stream as the app so that a seeded run matches it
 * (tests/chargen.oracle.test.mjs). A port of the clothing colors in the app's `Fashion`.
 */

const words = text => text.split("|").map(s => s.trim());

const PLAIN = words("White|Black|Gray|Charcoal|Navy|Blue|Light blue|Green|Olive|Khaki|Tan|Brown|Maroon|Red|Rust|Mustard|Orange|Yellow|Purple|Teal|Pink|Cream");
const WORK = words("Gray|Navy|Khaki|Tan|Brown|Olive|Orange|Dark green|Blue|Charcoal");
const SUIT = words("Charcoal|Navy|Black|Gray|Dark brown|Slate blue|Cream|Dark green|Burgundy");
const DENIM = words("Blue|Blue|Dark blue|Black|Black|Faded blue|Gray|Stonewashed");
const COAT = words("Black|Gray|Navy|Brown|Tan|Olive|Charcoal|Rust|Dark green|Burgundy");
const EVERY = words("plaid|striped|checked|paisley|polka dot|pinstriped|floral|camouflage|houndstooth|tie-dyed|gingham|argyle");
const SHOW = words("Hawaiian print|leopard print|zebra print|cartoon print|tiki print");
const PACK = words("Black|Tan, black trim|Turquoise|Turquoise, yellow trim|MPAD yellow, black trim|Gray-green, black trim|Neon green|Neon orange|Neon pink");

/** Patterns with a home, in the same order as the backgrounds in the Life Events tables. */
const HOME = [
  "buffalo plaid|bandana print|Hawaiian print", "kente-trimmed|dashiki print|mudcloth print|patchwork",
  "Andean stripe|Otomi embroidered|serape stripe|molas applique|Mapuche geometric", "Amazigh geometric|kilim|zellige tile|sadu stripe|ikat",
  "Ankara wax print|kente|mudcloth|shweshwe|kitenge", "seigaiha wave|sashiko-stitched|asanoha geometric|saekdong stripe|shibori-dyed",
  "Hawaiian print|tapa print|masi print|Maori koru|pareu floral", "batik|ikat|cloud-and-crane brocade|Hmong embroidered|songket-trimmed",
  "Vyshyvanka embroidered|folk floral|Khokhloma floral|striped folk weave", "tartan|herringbone|Breton stripe|Liberty floral|toile"
].map(words);
const HOME_PATTERNS = [/north american/i, /black american/i, /south american/i, /northern african/i, /southern african/i, /japan|korea/i,
  /pacific/i, /chinese/i, /slavic|central european/i, /english|french|european/i];

/**
 * The kind of garment decides the colors, how often it has a pattern (percent), a fixed pattern if it has one, and how
 * often it has trim (percent). `[pattern, colors, percentPatterned, fixedPattern, percentTrimmed]`.
 */
const KINDS = [
  [/^(?:t-shirt|blouse)/i, PLAIN, 25], [/^button down/i, PLAIN, 40], [/^hvy work shirt/i, WORK, 45],
  [/^thermal base/i, words("White|Black|Gray|Navy|Olive"), 0], [/dress$|skirt$/i, PLAIN, 45], [/^kilt/i, PLAIN, 90, "tartan"],
  [/^jeans/i, DENIM, 0], [/^trousers/i, SUIT, 12],
  [/^work pants|^dungarees|^coveralls|^thermal overalls|^colonial workwear|^armored flight|^pressurized flight/i, WORK, 0],
  [/^hunting pants/i, words("Olive|Brown|Tan|Gray"), 60, "camouflage"],
  [/^standard academic attire/i, words("Brown tweed|Gray|Navy|Charcoal|Forest green|Burgundy"), 15],
  [/^corporate business attire|^executive armored suit/i, SUIT, 5, "", 20], [/^diplomatic vest/i, SUIT, 0, "", 20],
  [/biker jacket|^leather armor/i, words("Black|Black|Brown|Oxblood|Tan"), 0],
  [/^(?:light|medium|heavy) (?:jacket|coat)|^ballistic cloth jacket/i, COAT, 12], [/^ballistic cloth (?:jumpsuit|vest)/i, COAT, 0],
  [/^lab scrubs/i, words("White|Light blue|Green|Teal"), 0], [/^field survey/i, words("Orange|Yellow|Olive|Tan|Red"), 0],
  [/^hat|^knit cap/i, PLAIN, 25], [/^scarf/i, PLAIN, 55], [/^gloves/i, words("Black|Brown|Gray|Tan|Navy"), 0], [/^belt \//i, words("Black|Brown|Tan"), 0]
];

/** @param {function(number): number} d  One die; each choice below is one die, as the app's `chance()` is one number. */
export function createFashion(d) {
  const roll = sides => d(sides, "", {auto: true});
  const pick = list => list[roll(list.length) - 1];
  const odds = percent => roll(100) <= percent;

  const home = background => {
    const i = HOME_PATTERNS.findIndex(r => r.test(background || ""));
    return HOME[odds(75) && i >= 0 ? i : roll(HOME.length) - 1];
  };
  const pattern = background => odds(55) ? pick(EVERY) : odds(75) ? pick(home(background)) : pick(SHOW);
  const dyed = (color, background) => `${color} ${pattern(background)}`;
  const trim = background => pick(home(background)).replace(/-?\s?(?:trimmed|embroidered|dyed|stitched)$/i, "");
  // A suit with a pattern keeps to quieter ones.
  const suited = background => odds(60) ? pick(words("paisley|pinstriped|houndstooth|checked|brocade|herringbone"))
    : pick(home(background).filter(x => !/print|bandana/.test(x)));

  /** A color for a garment, or nothing for uniforms, armor and equipment. */
  function color(name, background) {
    if ( /^backpack, /i.test(name) ) return pick(PACK);
    const kind = KINDS.find(k => k[0].test(name));
    if ( !kind ) return "";
    const [, colors, percent, fixed, trimmed] = kind;
    const base = pick(colors);
    if ( percent && odds(percent) ) return fixed ? `${base} ${fixed}` : colors === SUIT ? `${base} ${suited(background)}` : dyed(base, background);
    return trimmed && odds(trimmed) ? `${base}, ${trim(background)} trim` : base;
  }

  /** Give an item its color, once (an item that has one already, or none that fits, is left alone). Returns the item. */
  function tint(item, background) {
    if ( item.col === undefined ) {
      const found = color(item.name, background);
      if ( found ) item.col = found;
    }
    return item;
  }

  return {color, tint};
}
