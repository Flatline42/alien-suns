/**
 * Alien Suns rules tables. Pure data: no Foundry globals, so it can be unit-tested in Node.
 * Source of truth: the rules author's web companion app (see docs/ROADMAP.md). The tests in tests/oracle compare
 * this engine with the app's own rules code, so a difference shows up as a failing test.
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

/**
 * The names the skill and career data (imported from the web companion app) use for attributes, by our key.
 * Awareness is the average of the four senses; Build is derived.
 */
export const ATTRIBUTE_NAMES = {
  str: "Strength", sta: "Stamina", dex: "Dexterity", agil: "Agility", bld: "Build",
  int: "Intellect", rec: "Recall", ged: "General Education", intu: "Intuition", conv: "Conviction",
  emp: "Empathy", risk: "Risk Profile", comp: "Composure", lks: "Physical Looks", soc: "Social Background",
  opt: "Optical", aud: "Auditory", st: "Smell/Taste", tact: "Tactile", aware: "Awareness"
};

/** The reverse: our key by the data's attribute name. */
export const ATTRIBUTE_KEYS = Object.fromEntries(Object.entries(ATTRIBUTE_NAMES).map(([key, name]) => [name, key]));

/** Rolled (stored) attributes, i.e. everything that is not derived. */
export const STORED_ATTRIBUTES = Object.keys(ATTRIBUTES).filter(k => !ATTRIBUTES[k].derived);

/** Difficulty levels. */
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

/**
 * Opposed rolls: target number = OPPOSED_BASE + (your skill + your attribute DM) - their total, plus the usual
 * difficulty, modifiers, spent points and pain. Their total is typed in by the player.
 */
export const OPPOSED_BASE = 50;

/** A skill the character has not trained rolls at this level, plus the DM of the best attribute for it. */
export const UNTRAINED_SKILL_LEVEL = 10;

/**
 * Result tiers, ordered from best to worst. Margin = target - roll. `min` is the lowest margin in the tier.
 * `stress` is applied to the character (negative reduces stress).
 * `attack` is what the same margin means for an attack: multipliers on the weapon's damage against an unarmored
 * target, an armored target and an armored target when the damage is blunt; the stress an attack roll adds; the
 * Condition Levels a weapon or tool loses; and the penalty to fix a jam. Damage itself arrives with the combat phase.
 */
const attack = (key, unarmored, armored, blunt, stress = 0, wear = 0, jam = 0) =>
  ({key, unarmored, armored, blunt, stress, wear, jam});

export const RESULT_TIERS = [
  {key: "legendarySuccess", min: 61, success: true, stress: -2, attack: attack("devastatingStrike", 2, 1, 0.75)},
  {key: "greatSuccess", min: 41, success: true, stress: -1, attack: attack("cripplingHit", 1.5, 0.75, 0.5)},
  {key: "goodSuccess", min: 31, success: true, stress: 0, attack: attack("solidHit", 1, 0.5, 0.25)},
  {key: "success", min: 21, success: true, stress: 0, attack: attack("cleanHit", 0.75, 0.25, 0.1)},
  {key: "acceptable", min: 11, success: true, stress: 0, attack: attack("glancingHit", 0.5, 0.1, 0)},
  {key: "marginal", min: 6, success: true, stress: 0, attack: attack("superficialStrike", 0.25, 0, 0)},
  {key: "almost", min: 0, success: true, stress: 0, attack: attack("nearContact", 0.1, 0, 0)},
  {key: "close", min: -2, success: false, stress: 0, attack: attack("nearMiss", 0, 0, 0)},
  {key: "marginalFailure", min: -4, success: false, stress: 0, attack: attack("offAngleMiss", 0, 0, 0)},
  {key: "acceptableFailure", min: -9, success: false, stress: 0, attack: attack("clearMiss", 0, 0, 0)},
  {key: "failure", min: -19, success: false, stress: 0, attack: attack("wideMiss", 0, 0, 0, 1)},
  {key: "badFailure", min: -29, success: false, stress: 1, attack: attack("compromisedAttack", 0, 0, 0, 2, 1, -10)},
  {key: "epicFailure", min: -39, success: false, stress: 2, attack: attack("dropOrJam", 0, 0, 0, 3, 2, -20)},
  {key: "legendaryFailure", min: -59, success: false, stress: 3, attack: attack("tossOrHardJam", 0, 0, 0, 4, 3, -30)},
  {key: "catastrophicFailure", min: -Infinity, success: false, stress: 4, attack: attack("flingOrMisfire", 0, 0, 0, 5, 4)}
];

/** A natural 01 (the D100 alone, before any modifiers) always succeeds, unless a stress Break forces it not to. */
export const CRITICAL_SUCCESS = {
  key: "criticalSuccess", success: true, stress: -3, critical: true, attack: attack("criticalHit", 2, 2, 2)
};
/** A natural 100 always fails and is always a Break. */
export const CRITICAL_FAILURE = {
  key: "criticalFailure", success: false, stress: 0, critical: true, attack: attack("criticalFailure", 0, 0, 0, 0, 4)
};
/** The result when a stress Break forces the roll to fail. It is treated as an ordinary Failure. */
export const BROKEN_FAILURE_TIER = "failure";
export const BROKEN_FAILURE_KEY = "brokenFailure";

/** Stress is kept between 0 and this. Reaching it is a Breaking Point. */
export const STRESS_MAX = 100;

/**
 * Stress categories: how many stress dice are rolled, and which die faces cause a Break.
 * Stress dice are D10s subtracted from the D100. Each stress die showing `breakMin` or higher is a Break; the more
 * dice break, the worse the outcome (see BREAK_CONSEQUENCES). From CAT-3 a Break also fails the roll.
 * `max` is the highest stress value in the category.
 */
export const STRESS_TIERS = [
  {key: "cat1", max: 24, dice: 0, breakMin: null, failsOnBreak: false},
  {key: "cat2", max: 49, dice: 1, breakMin: 10, failsOnBreak: false},
  {key: "cat3", max: 74, dice: 2, breakMin: 9, failsOnBreak: true},
  {key: "cat4", max: 99, dice: 3, breakMin: 8, failsOnBreak: true},
  {key: "cat5", max: Infinity, dice: 4, breakMin: 7, failsOnBreak: true}
];

/**
 * What a Break brings, by the number of dice that broke (a natural 100 with no breaking die counts as one).
 * Every Break gets a Break Reaction, except four or more, which get a Catastrophic Response instead.
 * `condition` is the severity of the Condition that comes with it. Reaching 100 stress is a Breaking Point and gives
 * a Serious Condition without a reaction.
 */
export const BREAK_CONSEQUENCES = [
  {count: 1, reaction: true, catastrophic: false, condition: null},
  {count: 2, reaction: true, catastrophic: false, condition: "minor"},
  {count: 3, reaction: true, catastrophic: false, condition: "serious"},
  {count: 4, reaction: false, catastrophic: true, condition: "serious"}
];

/** Spending attributes: points per roll, at 1 point per +1 to the target number. */
export const SPEND_MAX_PER_ROLL = 10;
/** Skills with this attribute may take points from any of the four senses. */
export const SENSE_ATTRIBUTES = ["opt", "aud", "st", "tact"];
/** Intuition may be spent on any skill. */
export const SPEND_ANY_SKILL = "intu";
/** Conviction may be spent on Social skills. */
export const SPEND_SOCIAL_SKILL = "conv";

/** Dice for improvement. Skills add the INT DM; attribute recovery does not. */
export const ADVANCEMENT_DIE = "1d4";
export const RECOVERY_DIE = "1d4";

/** Highest a skill can go. */
export const SKILL_MAX = 100;

/** Pain: injuries subtract this much from every roll for each point of hit-location HP lost. */
export const PAIN_PER_HP_LOST = 2;

/**
 * Skill categories (from the skill list) whose skills count as Social: Conviction may be spent on them.
 * Names are as the skill data has them.
 */
export const SOCIAL_SKILL_CATEGORIES = ["Social", "Art & Culture", "Vice"];

/** Skills every new character has, at this level. Names are as the skill data has them. */
export const STARTER_SKILL_LEVEL = 25;
export const STARTER_SKILLS = [
  "Brawling", "Literacy", "Mathematics", "Science", "Computers", "Cooking (Home)", "Personal Grooming", "Dress & Style"
];

/** Skills that list one attribute in the data but are used with another on the character sheet. */
export const SKILL_ATTRIBUTE_FIXES = {"Cooking (Home)": "soc"};

/** Skill rating labels by level. From the spreadsheet; not yet in the rulebook. */
export const SKILL_RATINGS = [
  {key: "unqualified", max: 5}, {key: "greenhorn", max: 10}, {key: "novice", max: 20}, {key: "trainee", max: 30},
  {key: "apprentice", max: 40}, {key: "qualified", max: 50}, {key: "certified", max: 60}, {key: "specialist", max: 70},
  {key: "veteran", max: 80}, {key: "expert", max: 90}, {key: "authority", max: Infinity}
];

/* -------------------------------------------- */
/*  The body: hit locations, pain, Health, bleeding */
/* -------------------------------------------- */

/** Hit locations, in sheet order. */
export const LOCATIONS = ["head", "chest", "abdomen", "rightArm", "leftArm", "rightLeg", "leftLeg"];

/** A location's maximum HP is Build divided by this, rounded, at least 1. */
export const LOCATION_DIVISORS = [10, 5, 6, 8, 8, 7, 7];

/** Which location a D10 hit-location roll lands on (index into LOCATIONS), by die face 1-10. */
export const HIT_LOCATION_BY_DIE = [0, 1, 1, 1, 2, 2, 3, 4, 5, 6];

/**
 * Pain at a location by the percent of its HP left. Each band is [highest percent left, Category, key].
 * Category 5 is down; 4 is unconscious or in extreme pain.
 */
export const PAIN_BANDS = [
  {max: 10, category: 5, key: "c5"}, {max: 20, category: 4, key: "c4Down"}, {max: 30, category: 4, key: "c4Extreme"},
  {max: 40, category: 3, key: "c3Excruciating"}, {max: 50, category: 3, key: "c3Severe"},
  {max: 60, category: 2, key: "c2Undeniable"}, {max: 70, category: 2, key: "c2Dull"},
  {max: 80, category: 1, key: "c1Mild"}, {max: 90, category: 1, key: "c1Minor"},
  {max: Infinity, category: 0, key: "none"}
];

/** Bleed Boxes for the whole body, in four stages of four. */
export const BLEED_BOXES = 16;
export const BLEED_STAGES = ["light", "serious", "critical", "mortal"];

/** How Build is worked out. "average" is the mean of the four physical attributes; "formula" is (STR + STA) - AGIL. */
export const BUILD_FORMULAS = ["average", "formula"];
export const DEFAULT_BUILD_FORMULA = "average";

/** Action Points: a base, less or more for the Bulk of what is worn, and one less when carrying more than STR allows. */
export const ACTION_POINT_BASE = 3;
/** [highest Bulk, Action Point change], first that fits; anything above the last is the final change. */
export const ACTION_POINT_BULK = [[5, 2], [7, 0], [9, -1], [11, -2], [Infinity, -3]];

/* -------------------------------------------- */
/*  Gear: condition, quality, ammunition, armor class */
/* -------------------------------------------- */

/**
 * Condition levels, best first. `toHit` is added to an attack roll with a weapon in that condition, `dm` to a roll made
 * with a tool or other item, and `damage` to the damage a weapon does. Ruined gear is useless.
 */
export const CONDITIONS = [
  {key: "mint", toHit: 10, dm: 40}, {key: "pristine", toHit: 7, dm: 30}, {key: "new", toHit: 3, dm: 20},
  {key: "good", toHit: 1, dm: 10}, {key: "used", toHit: 0, dm: 0}, {key: "worn", toHit: -1, dm: -10},
  {key: "shabby", toHit: -3, dm: -20}, {key: "malfunctioning", toHit: -5, dm: -30}, {key: "damaged", toHit: -7, dm: -35},
  {key: "broken", toHit: -10, dm: -40}, {key: "ruined", toHit: -50, dm: -50}
];
export const DEFAULT_CONDITION = "new";

/**
 * Quality levels, worst first. `damage` is added to a weapon's damage and `dm` to a roll made with the item. The three
 * "Reliable" lines are the same quality for a different kind of user (expeditionary, industrial, military).
 */
export const QUALITIES = [
  {key: "kludged", damage: 0, dm: -50}, {key: "adHoc", damage: 0, dm: -40}, {key: "inferior", damage: 0, dm: -30},
  {key: "knockOff", damage: 0, dm: -20}, {key: "cheap", damage: 0, dm: -10}, {key: "standard", damage: 0, dm: 0},
  {key: "reliableExpeditionary", damage: 1, dm: 10}, {key: "reliableIndustrial", damage: 2, dm: 10},
  {key: "reliableMilitary", damage: 3, dm: 10}, {key: "reliable", damage: 2, dm: 10}, {key: "highEnd", damage: 3, dm: 20},
  {key: "elite", damage: 4, dm: 30}, {key: "hiTech", damage: 5, dm: 40}, {key: "experimental", damage: 10, dm: 50}
];
export const DEFAULT_QUALITY = "standard";

/** The app writes Condition and Quality as words, in the same order as our keys. */
export const APP_CONDITIONS = ["Mint", "Pristine", "New", "Good", "Used", "Worn", "Shabby", "Malfunctioning", "Damaged", "Broken", "Ruined"];
export const APP_QUALITIES = [
  "Kludged", "Ad-Hoc", "Inferior", "Knock-off", "Cheap", "Standard", "Reliable (Expeditionary)", "Reliable (Industrial)",
  "Reliable (Military)", "Reliable", "High-End", "Elite", "Hi-Tech", "Experimental"
];

/** Damage added by the kind of round a gun is loaded with, by the last word of its ammunition name. Others add 0. */
export const AMMO_DAMAGE = {
  FMJ: 0, AP: 0, APFSDS: 5, API: 1, APIT: 1, BT: 0, Flechette: -1, FR: -2, Gauss: 2, HP: 2, JHP: 3, LRN: -1, SP: 1
};

/** Armor Class, from the Roman numeral the lists use. */
export const ARMOR_CLASS = {0: 0, I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7};

/** Weapon ranges, nearest first. The lists give a modifier for each, or nothing where the weapon cannot be used. */
export const RANGE_BANDS = ["PB", "ML", "CL", "SH", "MD", "FR", "L", "VL", "D", "EX"];

/** What a new character is wearing. The lists have both. */
export const STARTER_CLOTHES = ["T-Shirt / Blouse", "Jeans"];

/* -------------------------------------------- */
/*  Attacks                                     */
/* -------------------------------------------- */

/** Fire modes: the modifier to hit. Single shots are always possible; the rest need a weapon that fires automatically. */
export const FIRE_MODES = {single: 0, semi: -5, burst: 0, auto: -10};
/** A Burst fires this many rounds. Full-Auto empties the magazine. */
export const BURST_ROUNDS = 5;
/** How many rounds of a Burst or Full-Auto fire can hit, before the outcome's multiplier. A World setting may change them. */
export const DEFAULT_BURST_HITS = 3;
export const DEFAULT_AUTO_HITS = 5;

/** Skills a punch, kick or grapple is rolled with, best one the character has is used. */
export const MELEE_SKILLS = ["Hand to Hand", "Boxing", "Brawling", "Street Fighting", "Karate", "Jiu-Jitsu", "Capoeira", "Dambe"];
/** Skills a firearm is rolled with. Heavy weapons prefer the Heavy Weapons skill. */
export const GUN_SKILLS = [
  "PMFT: Paramilitary Firearms Training", "CFT: Civilian Firearms Training", "CQFT: Close Quarters Firearms Training",
  "MFT: Marksman Firearms Training", "HWFT: Heavy Weapons Firearms Training", "Spray & Pray"
];
export const HEAVY_WEAPON_SKILL = GUN_SKILLS[4];

/** Throwing a melee weapon: the modifier by size at range band 2 (Close) and 3 (Short). A size not listed cannot be thrown that far. */
export const THROWN_MODIFIERS = {S: {2: -20, 3: -40}, M: {2: -30}};
/** Swinging a large weapon in tight spaces, at point blank and melee range. */
export const CLOSE_QUARTERS_MODIFIERS = {L: [-10, 0], XL: [-20, -10]};
/** A Boat Tail round gains this at Far range and beyond (range band 5). */
export const BOAT_TAIL_BONUS = 10;
export const BOAT_TAIL_FROM_BAND = 6;

/** The four kinds of people in a character's life. A Bond is someone the character is close to; the others are useful or dangerous. */
export const CONTACT_KINDS = ["Bond", "Contact", "Ally", "Enemy"];
/** Whether the person is alive. A person who has died or gone missing stays on the sheet. */
export const CONTACT_STATES = ["Living", "Deceased", "Missing"];
/** The six figures the app gives a person it has rolled details for, in its order. */
export const NPC_ATTRIBUTES = ["PHYS", "INT", "CONV", "LKS", "SOC", "AWAR"];
