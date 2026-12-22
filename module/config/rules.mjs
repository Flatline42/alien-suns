/**
 * Alien Suns rules tables. Pure data and functions: no Foundry globals, so it can be unit-tested in Node.
 * Source of truth: the rulebook ("PLAYER CHARGEN.md"). Where the spreadsheet differs, the rulebook wins.
 */

/** Attribute groups, in sheet order. */
export const ATTRIBUTE_GROUPS = {
  physical: ["str", "sta", "dex", "agil", "bld"],
  mental: ["int", "rec", "ged", "intu", "conv"],
  social: ["emp", "risk", "comp", "lks", "soc"],
  awareness: ["opt", "aud", "st", "tact", "aware"]
};

/** Attribute definitions. `derived` attributes are computed, not rolled. */
export const ATTRIBUTES = {
  str: {abbr: "STR", group: "physical"},
  sta: {abbr: "STA", group: "physical"},
  dex: {abbr: "DEX", group: "physical"},
  agil: {abbr: "AGIL", group: "physical"},
  bld: {abbr: "BLD", group: "physical", derived: true},
  int: {abbr: "INT", group: "mental"},
  rec: {abbr: "REC", group: "mental"},
  ged: {abbr: "GED", group: "mental"},
  intu: {abbr: "INTU", group: "mental", spendable: true},
  conv: {abbr: "CONV", group: "mental", spendable: true},
  emp: {abbr: "EMP", group: "social"},
  risk: {abbr: "RISK", group: "social"},
  comp: {abbr: "COMP", group: "social"},
  lks: {abbr: "LKS", group: "social"},
  soc: {abbr: "SOC", group: "social"},
  opt: {abbr: "OPT", group: "awareness"},
  aud: {abbr: "AUD", group: "awareness"},
  st: {abbr: "S/T", group: "awareness"},
  tact: {abbr: "TACT", group: "awareness"},
  aware: {abbr: "AWARE", group: "awareness", derived: true}
};

/** Rolled (stored) attributes, i.e. everything that is not derived. */
export const STORED_ATTRIBUTES = Object.keys(ATTRIBUTES).filter(k => !ATTRIBUTES[k].derived);

/** Difficulty levels. Rulebook: "Determining Difficulty". */
export const DIFFICULTIES = [
  {key: "obvious", mod: 15},
  {key: "simple", mod: 10},
  {key: "easy", mod: 5},
  {key: "routine", mod: 0},
  {key: "difficult", mod: -10},
  {key: "challenging", mod: -15},
  {key: "hard", mod: -20},
  {key: "impossible", mod: -25},
  {key: "hopeless", mod: -30},
  {key: "dismal", mod: -35},
  {key: "desperate", mod: -40},
  {key: "despairing", mod: -50}
];

export const DEFAULT_DIFFICULTY = "routine";

/**
 * Result tiers, ordered from best to worst. Rulebook: "Making the Roll".
 * Margin = target - roll. `min` is the lowest margin that falls in the tier.
 * `stress` is applied to the character (negative reduces stress).
 *
 * ASSUMPTIONS awaiting rules-author confirmation:
 *  - Margin 0-1 is not in the rulebook table. Treated as Marginal Success (a roll equal to the target succeeds).
 *  - Stress relief on good rolls (-1/-2/-3) is taken from the spreadsheet; the rulebook only lists stress gains.
 */
export const RESULT_TIERS = [
  {key: "legendarySuccess", min: 200, success: true, stress: -2, damage: "x1.50"},
  {key: "incredibleSuccess", min: 41, success: true, stress: -2, damage: "x1.25"},
  {key: "greatSuccess", min: 31, success: true, stress: -1, damage: "100%"},
  {key: "goodSuccess", min: 21, success: true, stress: 0, damage: "75%"},
  {key: "success", min: 11, success: true, stress: 0, damage: "50%"},
  {key: "acceptableSuccess", min: 6, success: true, stress: 0, damage: "25%"},
  {key: "marginalSuccess", min: 0, success: true, stress: 0, damage: "10%"},
  {key: "softFail", min: -2, success: false, stress: 0},
  {key: "nearMiss", min: -4, success: false, stress: 0},
  {key: "marginalFailure", min: -9, success: false, stress: 0},
  {key: "acceptableFailure", min: -19, success: false, stress: 0},
  {key: "failure", min: -29, success: false, stress: 0},
  {key: "badFailure", min: -39, success: false, stress: 1},
  {key: "epicFailure", min: -199, success: false, stress: 2},
  {key: "legendaryFailure", min: -Infinity, success: false, stress: 3, fumble: "maybe"}
];

/** Natural 01 and natural 100 override the margin. */
export const CRITICAL_SUCCESS = {key: "criticalSuccess", success: true, stress: -3, damage: "x2", critical: true};
/** Stress for a natural 100 is not defined by the rulebook; fumble is flagged instead. */
export const CRITICAL_FAILURE = {key: "criticalFailure", success: false, stress: 0, critical: true, fumble: "required"};

/** Stress tiers. ASSUMPTION: thresholds from the spreadsheet; the rulebook says "10+ adds a die". Pending. */
export const STRESS_TIERS = [
  {key: "cat1", max: 10, dice: 0},
  {key: "cat2", max: 30, dice: 1},
  {key: "cat3", max: 50, dice: 2},
  {key: "cat4", max: 80, dice: 3},
  {key: "cat5", max: Infinity, dice: 4}
];

/**
 * Skill advancement. Skills marked for improvement (usually after a failed use) each gain this die in percent
 * when the player rolls improvements. PLACEHOLDER: the rules author has yet to confirm the exact procedure.
 */
export const ADVANCEMENT_DIE = "1d4";

/** Highest a skill can go. Confirmed by the rules author. */
export const SKILL_MAX = 100;

/** Skill categories (sheet columns). */
export const SKILL_CATEGORIES = ["physical", "mental", "social", "awareness"];

/**
 * Proof-of-concept skills, from the spreadsheet. The full closed skill list is pending from the rules author.
 * Given to every new character.
 */
export const STARTER_SKILLS = [
  {name: "Brawling", category: "physical", attribute: "str", combat: true},
  {name: "Literacy", category: "mental", attribute: "ged"},
  {name: "Mathematics", category: "mental", attribute: "ged"},
  {name: "Basic Science", category: "mental", attribute: "ged"},
  {name: "Computers", category: "mental", attribute: "ged"},
  {name: "Cooking", category: "social", attribute: "soc"},
  {name: "Personal Grooming", category: "social", attribute: "lks"},
  {name: "Dress & Style", category: "social", attribute: "lks"}
];

/** Skill rating labels by level. From the spreadsheet; not yet in the rulebook. */
export const SKILL_RATINGS = [
  {key: "unqualified", max: 5}, {key: "greenhorn", max: 10}, {key: "novice", max: 20}, {key: "trainee", max: 30},
  {key: "apprentice", max: 40}, {key: "qualified", max: 50}, {key: "certified", max: 60}, {key: "specialist", max: 70},
  {key: "veteran", max: 80}, {key: "expert", max: 90}, {key: "authority", max: Infinity}
];
