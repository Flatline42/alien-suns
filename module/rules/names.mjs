/**
 * Names for the people in a character's life, from the lists in data/names.json. A name fits a background (an
 * ethnicity the tables list) and a gender; a relative shares the character's background and often their family name.
 * Pure functions, no Foundry globals; dice come from `d(sides)`. Compared with the web companion app in
 * tests/bonds.oracle.test.mjs.
 */

/** The background the Life Events tables list for a person: ten of them. */
export const backgroundsOf = life => life["roll|background|roll|relationship"][0].r.map(row => row[1]);

/** What a half-brother or half-sister is, in a sentence. */
export const HALF_SIBLING_NOTE = "A parent's child from an earlier relationship. You did not know about them until you met.";

/**
 * @param {object[]} pools  data/names.json.
 * @param {function(number): number} d  One die.
 */
export function createNames(pools, d) {
  const lists = pools.map(p => ({re: new RegExp(p.pattern, p.flags), male: p.male, female: p.female, either: p.either, family: p.family}));
  const some = list => list[d(list.length, "", {auto: true}) - 1];

  /** The name list for a background; a background with none of its own gets a random list. */
  const pool = background => lists.find(p => p.re.test(background || "")) ?? some(lists);
  const familyName = background => some(pool(background).family);
  const person = (gender, background) => {
    const p = pool(background);
    const given = /^m/i.test(gender) ? p.male.concat(p.either) : /^f/i.test(gender) ? p.female.concat(p.either) : p.either;
    return `${some(given)} ${some(p.family)}`;
  };

  /** The gender and background a name given out earlier fits, and its family name. */
  const guess = name => {
    const [given, ...rest] = String(name || "").split(" ");
    const family = rest.join(" ");
    const fits = key => lists.some(p => p[key].includes(given));
    return {
      gender: fits("male") && !fits("female") ? "Male" : fits("female") && !fits("male") ? "Female" : "",
      pool: lists.find(p => p.family.includes(family)), family
    };
  };

  /** Which of the backgrounds a list belongs to. */
  const label = (p, backgrounds) => p && backgrounds.find(b => pool(b) === p);

  /**
   * Someone named by how they are related to the character: a gender, background and family name that fit.
   * @param {object} character  Its `name` and `kin` (the character's background) are read, and `kin` set if there is none.
   * @param {string} who        "Mother or father", "A brother or sister", "A teacher or mentor"...
   * @param {string[]} backgrounds
   * @param {object} [known]    `{gender, eth}` when already settled.
   * @returns {{gender: string, eth: string, name: string, rel: string}}
   */
  function relative(character, who, backgrounds, known = {}) {
    const w = String(who || "");
    const like = /^like|foster|\bstep|other parent/i.test(w);
    const female = !like && /\b(?:mother|sister|aunt|grandmother|wife|daughter)\b/i.test(w);
    const male = !like && /\b(?:father|brother|uncle|grandfather|husband|son)\b/i.test(w);
    const die = d(10, "", {auto: true});
    const gender = female && !male ? "Female" : male && !female ? "Male" : known.gender || (die <= 4 ? "Male" : die <= 6 ? "Androgynous" : "Female");
    const half = /^half-/i.test(w);
    const blood = !like && !half && /\b(?:mother|father|parent|brother|sister|sibling|son|daughter|grand\w+)\b/i.test(w);
    const near = half || (!like && /\b(?:aunt|uncle|cousin|relative)\b/i.test(w));
    const own = guess(character.name);
    if ( (blood || near) && !character.kin ) {
      const first = String(character.name || "").split(" ")[0];
      character.kin = label(own.pool, backgrounds) || label(lists.find(p => p.male.concat(p.female, p.either).includes(first)), backgrounds) || some(backgrounds);
    }
    const background = known.eth || (blood || near ? character.kin : some(backgrounds));
    const given = person(gender, background).split(" ")[0];
    const name = own.family && (blood || (near && d(2, "", {auto: true}) === 1)) ? `${given} ${own.family}` : person(gender, background);
    const by = (m, f, n) => /^m/i.test(gender) ? m : /^f/i.test(gender) ? f : n;
    const rel = /^mother or father$/i.test(w) ? by("Father", "Mother", "Parent")
      : /^a brother or sister$/i.test(w) ? by("Brother", "Sister", "Sibling")
        : /^half-sibling$/i.test(w) ? by("Half-brother", "Half-sister", "Half-sibling")
          : /^a step-parent$/i.test(w) ? by("Stepfather", "Stepmother", "Step-parent")
            : /^a grandparent$/i.test(w) ? by("Grandfather", "Grandmother", "Grandparent")
              : /^an aunt or uncle$/i.test(w) ? by("Uncle", "Aunt", "Parent's sibling")
                : /^a husband, wife or partner$/i.test(w) ? by("Husband", "Wife", "Partner")
                  : /^a son or daughter$/i.test(w) ? by("Son", "Daughter", "Child") : w;
    return {gender, eth: background, name, rel};
  }

  /** A gender for someone made up: a D10, 1-4 Male, 5-6 Androgynous, 7-10 Female. */
  const sex = () => {
    const die = d(10, "", {auto: true});
    return die <= 4 ? "Male" : die <= 6 ? "Androgynous" : "Female";
  };

  /** A random person: the background, the gender and a name that fits both. */
  function anyone(backgrounds) {
    const eth = some(backgrounds);
    const gender = sex();
    return {eth, gender, name: person(gender, eth)};
  }

  /**
   * Fill in the background and gender of a character that has none yet, from the name it has or by chance.
   * @param {object} character  Its `name`, `kin` and `gender` are read; `kin` and `gender` are set if blank.
   * @param {string[]} backgrounds
   */
  function settle(character, backgrounds) {
    const own = guess(character.name);
    if ( !character.kin ) {
      const first = String(character.name || "").split(" ")[0];
      character.kin = label(own.pool, backgrounds) || label(lists.find(p => p.male.concat(p.female, p.either).includes(first)), backgrounds) || some(backgrounds);
    }
    if ( !character.gender ) character.gender = own.gender || sex();
  }

  /** Which name list (and so which look) a background has, or a random one when it has none of its own. */
  const listNumber = background => {
    const i = lists.findIndex(p => p.re.test(background || ""));
    return i < 0 ? d(lists.length, "", {auto: true}) - 1 : i;
  };

  return {pool, familyName, person, guess, label, relative, anyone, settle, listNumber, some};
}
