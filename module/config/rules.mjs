/**
 * Alien Suns rules tables. Pure data: no Foundry globals, so it can be unit-tested in Node.
 * Source of truth for rolls: "Actions.pdf" (Alien Suns Preliminary Rule Book, "How Actions Work" and "Action Rules").
 * Anything marked ASSUMPTION is a gap in that document, awaiting the rules author.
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
  intu: {abbr: "INTU", group: "mental"},
  conv: {abbr: "CONV", group: "mental"},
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

/** Difficulty levels. "Difficulty Levels" table. */
export const DIFFICULTIES = [
  {key: "obvious", mod: 30},
  {key: "simple", mod: 20},
  {key: "easy", mod: 10},
  {key: "routine", mod: 0},
  {key: "difficult", mod: -10},
  {key: "challenging", mod: -20},
  {key: "hard", mod: -30},
  {key: "impossible", mod: -40},
  {key: "hopeless", mod: -50},
  {key: "dismal", mod: -60},
  {key: "desperate", mod: -70},
  {key: "hailMary", mod: -80}
];

export const DEFAULT_DIFFICULTY = "routine";

/** Opposed rolls: target number = OPPOSED_BASE + (your skill - their skill). No difficulty applies. */
export const OPPOSED_BASE = 50;

/**
 * Result tiers, ordered from best to worst. "Roll Results" table.
 * Margin = target - roll. `min` is the lowest margin that falls in the tier.
 * `stress` is applied to the character (negative reduces stress).
 * Damage by result is not part of this rule set; combat is a separate section.
 */
export const RESULT_TIERS = [
  {key: "legendarySuccess", min: 61, success: true, stress: -4},
  {key: "greatSuccess", min: 41, success: true, stress: -3},
  {key: "goodSuccess", min: 31, success: true, stress: -2},
  {key: "success", min: 21, success: true, stress: -1},
  {key: "acceptable", min: 11, success: true, stress: 0},
  {key: "marginal", min: 6, success: true, stress: 0},
  {key: "pyrrhicVictory", min: 0, success: true, stress: 0},
  {key: "close", min: -2, success: false, stress: 0},
  {key: "marginalFailure", min: -4, success: false, stress: 0},
  {key: "acceptableFailure", min: -9, success: false, stress: 0},
  {key: "failure", min: -19, success: false, stress: 0},
  {key: "badFailure", min: -29, success: false, stress: 1},
  {key: "epicFailure", min: -39, success: false, stress: 2},
  {key: "legendaryFailure", min: -59, success: false, stress: 3},
  {key: "catastrophicFailure", min: -Infinity, success: false, stress: 4}
];

/** A natural 01 (the D100 alone, before any modifiers) always succeeds. */
export const CRITICAL_SUCCESS = {key: "criticalSuccess", success: true, stress: -5, critical: true};
/** A natural 100 always fails and is an automatic Break. */
export const CRITICAL_FAILURE = {key: "criticalFailure", success: false, stress: 0, critical: true};
/** The result when a stress Break forces the roll to fail. */
export const BROKEN_FAILURE = {key: "brokenFailure", success: false, stress: 0};

/**
 * Stress categories: how many stress dice are rolled, and which die faces cause a Break.
 * Stress dice are D10s subtracted from the D100.
 * A stress die showing `breakMin` or higher triggers a Break; if `failsOnBreak`, the roll also fails.
 * ASSUMPTION: the stress thresholds (max) are the spreadsheet's. The rulebook does not give them yet.
 */
export const STRESS_TIERS = [
  {key: "cat1", max: 10, dice: 0, breakMin: null, failsOnBreak: false},
  {key: "cat2", max: 30, dice: 1, breakMin: 10, failsOnBreak: false},
  {key: "cat3", max: 50, dice: 2, breakMin: 9, failsOnBreak: true},
  {key: "cat4", max: 80, dice: 3, breakMin: 8, failsOnBreak: true},
  {key: "cat5", max: Infinity, dice: 4, breakMin: 7, failsOnBreak: true}
];

/** "Spending Attributes": points per roll, at 1 point per +1 DM. */
export const SPEND_MAX_PER_ROLL = 10;

/** Dice for "Getting Better". Skills add the INT DM; attribute recovery does not. */
export const ADVANCEMENT_DIE = "1d4";
export const RECOVERY_DIE = "1d4";

/** Highest a skill can go. */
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
