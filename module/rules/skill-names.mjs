/**
 * Finding a skill from the name a table or career page gives it. The pages are loose: "Basic Repair", "Science
 * (Academic)", "Pilot", "Martial Arts" and "Vehicle: Ground" can all mean skills in the list.
 * Pure functions, no Foundry globals. Compared with the web companion app in tests/chargen.oracle.test.mjs.
 */

/** Plain text: dashes, quotes and non-breaking spaces made ordinary. */
export const normalize = text => String(text ?? "")
  .replace(/[\u2212\u2013\u2014]/g, "-").replace(/\u00d7/g, "x").replace(/[\u2018\u2019]/g, "'")
  .replace(/[\u201c\u201d]/g, '"').replace(/\u00a0/g, " ").trim();

/** Lower-case words separated by single spaces, for comparing names. */
export const nameKey = text => normalize(text).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const MARTIAL_ARTS = ["Karate", "Jiu-Jitsu", "Capoeira", "Dambe", "Boxing", "Hand to Hand"];
export const SURVIVAL_ENVIRONMENTS = ["Vacuum", "Arctic", "Desert / Arid", "Cold", "Tropical", "Temperate", "Hostile Atmosphere"];

/** Skills a name is allowed to keep the word "skill" or "training" in. */
const KEEPS_WORD = /strength|agility|dexterity|endurance|firearms|ai|animal/i;

/**
 * @param {object[]} skills    The skill list (data/skills.json).
 * @param {Object<string, string>} aliases  Other names for skills (data/skill-aliases.json). An empty value means none.
 * @param {function(string[], string): string} choose  Picks one of a list of names when the page leaves it open.
 * @returns {function(string): ({skill: object, focus?: string, also?: object}|null)}
 */
export function createSkillResolver(skills, aliases, choose) {
  const byKey = new Map();
  for ( const s of skills ) {
    byKey.set(nameKey(s.n), s);
    // "CQFT: Close Quarters Firearms Training" is also known as "CQFT" and as the long name.
    const m = /^([A-Z]+FT): (.+)$/.exec(s.n);
    if ( m ) { byKey.set(nameKey(m[1]), s); byKey.set(nameKey(m[2]), s); }
  }

  function resolve(name) {
    const cleaned = normalize(name).replace(/\*/g, "")
      .replace(/\bskills?\b|\btraining\b(?=\s*$)/gi, (m, offset, whole) => (KEEPS_WORD.test(whole) ? m : "")).trim();
    const key = nameKey(cleaned);
    if ( /^martial arts/.test(key) ) return {skill: byKey.get(nameKey(choose(MARTIAL_ARTS, "Choose a Martial Art")))};
    if ( /^cybernetics hardware wetware/.test(key) ) return {skill: byKey.get("cybernetics hardware"), also: byKey.get("cybernetics wetware")};
    if ( byKey.has(key) ) return {skill: byKey.get(key)};
    if ( aliases[key] !== undefined ) return aliases[key] ? resolve(aliases[key]) : null;
    // "Language (Spanish)" or "Expert: Art": the skill, with what it is for.
    const parts = /^(.+?)\s*\(([^)]*)\)?0?$/.exec(cleaned) || /^([A-Za-z' ]+):\s*(.+)$/.exec(cleaned);
    if ( parts ) {
      const base = resolve(parts[1]);
      if ( base ) {
        if ( base.skill.sel && !/^(select|cascade|one |your choice|player)/i.test(parts[2]) ) base.focus = parts[2].replace(/^(your|the) /i, "");
        return base;
      }
    }
    const trimmed = key.replace(/ (select|cascade)$/, "");
    return trimmed !== key ? resolve(trimmed) : null;
  }
  return resolve;
}
