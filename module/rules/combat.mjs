/**
 * Attacks and damage: what an attack is rolled against, what it does, what it does to armor and to the weapon.
 * Pure functions, no Foundry globals. Compared with the web companion app in tests/combat.oracle.test.mjs.
 */
import {
  AMMO_DAMAGE, BOAT_TAIL_BONUS, BOAT_TAIL_FROM_BAND, BURST_ROUNDS, CLOSE_QUARTERS_MODIFIERS, DEFAULT_AUTO_HITS,
  DEFAULT_BURST_HITS, FIRE_MODES, GUN_SKILLS, HEAVY_WEAPON_SKILL, MELEE_SKILLS, THROWN_MODIFIERS
} from "../config/rules.mjs";
import {ammoKey, armorClassLevel, conditionRow, qualityRow} from "./gear.mjs";

/**
 * The skills an attack can be rolled with.
 * @param {object|null} weapon  `{kind, skills}`, or null for an unarmed attack.
 */
export function attackSkillNames(weapon) {
  if ( !weapon ) return MELEE_SKILLS;
  if ( weapon.kind === "gun" ) {
    return weapon.skills.includes(HEAVY_WEAPON_SKILL) ? [HEAVY_WEAPON_SKILL, ...GUN_SKILLS.slice(0, 4)] : GUN_SKILLS;
  }
  return weapon.skills;
}

/** Skills that stay with ranged weapons: using a gun with any other Weapons skill, or a Melee skill, is striking with it. */
const RANGED_SKILLS = [...GUN_SKILLS, "Archery", "Weaponsmith"];
const CLOSE_QUARTERS_SKILL = GUN_SKILLS[2];
const CLOSE_QUARTERS_CLUB_LEVEL = 50;
/** Striking with a gun by choice, at Close Quarters Firearms Training 50%, is as easy as Point Blank. */
const CLUB_POINT_BLANK = 5;

/**
 * Whether a gun is being used as a club: it is held and swung, not fired. That is so with a Melee skill, or a Weapons skill
 * that is not a ranged one, and also when a character with Close Quarters Firearms Training 50% or more chooses to strike.
 * @param {object} p
 * @param {object|null} p.weapon  The weapon (`kind`).
 * @param {{name: string, category: string}|null} p.skill  The skill chosen for the attack.
 * @param {string} [p.mode]
 * @param {number} [p.closeQuarters]  The character's level in Close Quarters Firearms Training (0 if none).
 */
export function isClubbed({weapon, skill, mode = "single", closeQuarters = 0}) {
  if ( weapon?.kind !== "gun" || !skill ) return false;
  if ( mode === "club" && skill.name === CLOSE_QUARTERS_SKILL && closeQuarters >= CLOSE_QUARTERS_CLUB_LEVEL ) return true;
  return skill.category === "Melee" || (skill.category === "Weapons" && !RANGED_SKILLS.includes(skill.name));
}

/** The damage a gun does as a club: a handgun 4, a rifle 6, anything larger 8. Size L, and anything named a rifle, is a rifle. */
const clubDamage = (name, size) => /^XL?$/.test(size) ? 8 : size === "L" || /\b(?:rifle|carbine|ACR|shotgun)\b/i.test(name) ? 6 : 4;

/** A gun as it is held when it is swung: a blunt weapon of Class II (a Class I gun stays Class I). */
export function clubWeapon(weapon) {
  const size = weapon.size || "M";
  return {
    ...weapon, club: true, kind: "melee", damageType: "Blunt", class: weapon.class === "I" ? "I" : "II",
    damage: clubDamage(weapon.name || "", size), size: /^XL?$/.test(size) ? "XL" : size === "P" ? "S" : size,
    thrown: false, skills: []
  };
}

/**
 * The skill an attack is rolled with: the best one the character has (level plus attribute DM). A heavy weapon uses
 * Heavy Weapons training if there is any.
 * @param {{name: string, level: number, dm: number}[]} owned  The character's skills.
 * @returns {object|null}  The chosen skill, or null if the character has none that fits.
 */
export function bestAttackSkill(owned, weapon) {
  const names = attackSkillNames(weapon);
  const fits = owned.filter(s => names.includes(s.name));
  if ( weapon?.kind === "gun" && weapon.skills.includes(HEAVY_WEAPON_SKILL) ) {
    const heavy = fits.find(s => s.name === HEAVY_WEAPON_SKILL);
    if ( heavy ) return heavy;
  }
  return [...fits].sort((a, b) => (b.level + b.dm) - (a.level + a.dm))[0] ?? null;
}

/** Rounds a burst of the given mode uses: one, five for a Burst, the whole magazine for Full-Auto. */
export const roundsFired = (mode, loaded) => mode === "burst" ? BURST_ROUNDS : mode === "auto" ? loaded : 1;

/**
 * What an attack adds to or takes from the target number, besides the skill, difficulty and pain.
 * @param {object} p
 * @param {object|null} p.weapon  `{kind, size, thrown, ranges, condition, loaded (ammunition name), rounds (in the magazine)}`; null for unarmed.
 * @param {number} p.range        Range band, 0 (Point Blank) to 9 (Extreme).
 * @param {string} [p.mode]       "single", "semi", "burst" or "auto". Guns only.
 * @returns {{parts: {key: string, value: number}[], error: string|null, rounds: number}}
 *   `error` is a language key suffix when the attack cannot be made.
 */
export function attackModifiers({weapon, range, mode = "single"}) {
  const parts = [];
  let error = null;
  const add = (key, value) => { if ( value ) parts.push({key, value}); };
  let rounds = 0;
  if ( !weapon ) {
    if ( range > 1 ) error = "tooFarToReach";
    return {parts, error, rounds};
  }
  if ( weapon.club && mode === "club" ) add("pointBlank", CLUB_POINT_BLANK);
  if ( weapon.kind === "gun" ) {
    const modifier = weapon.ranges[range];
    if ( modifier == null ) error = "outOfRange";
    add("range", modifier || 0);
    add(mode, FIRE_MODES[mode] || 0);
    if ( ammoKey(weapon.loaded) === "BT" && range >= BOAT_TAIL_FROM_BAND ) add("boatTail", BOAT_TAIL_BONUS);
    rounds = roundsFired(mode, weapon.rounds);
    if ( weapon.rounds < 1 ) error ??= "empty";
    else if ( mode === "burst" && weapon.rounds < rounds ) error ??= "burstShort";
  } else if ( range > 1 ) {
    if ( weapon.club ) error = "tooFarToStrike";
    else if ( !weapon.thrown ) error = "cannotThrow";
    else {
      const table = THROWN_MODIFIERS[weapon.size] ?? {};
      if ( table[range] === undefined ) error = "tooFarToThrow";
      else add("thrown", table[range]);
    }
  } else if ( /L/.test(weapon.size) ) {
    add("closeQuarters", (CLOSE_QUARTERS_MODIFIERS[weapon.size] ?? CLOSE_QUARTERS_MODIFIERS.L)[range] || 0);
  }
  add("weaponCondition", conditionRow(weapon.condition).toHit);
  return {parts, error, rounds};
}

/** Vibro-Edge blades treat armor as one Class lower, which is the same as counting as one Class higher. */
const VIBRO_EDGE = /Vibro-Edge/i;

/**
 * What a glancing blow does to armor of a higher Class than the weapon: a Critical Hit still lowers its AR.
 * One Class apart it takes the whole base damage; each further Class halves it again.
 */
const glance = (base, gap) => Math.round(base * (gap === 1 ? 1 : 1 / 2 ** gap));

/**
 * Armor against one attack's hits.
 * @param {object} p
 * @param {""|"hand"|"blunt"|"ap"} p.kind  Unarmed, a blunt weapon, armor-piercing ammunition, or anything else.
 * @param {number} p.weaponClass  The weapon's Class (0 unarmed).
 * @param {number} p.targetClass  The armor's Class.
 * @param {number} p.ar           The armor's Armor Rating.
 * @param {number} p.damage       Damage of each hit.
 * @param {number} p.base         Damage before the result's multiplier (for a glancing Critical Hit).
 * @param {number} p.hits
 * @param {boolean} p.critical    A natural Critical Hit.
 * @param {number} p.piercing     How many Classes the ammunition pierces (APFSDS 2, AP 1).
 * @param {number} p.perVolley    Hits counted as one volley by a glancing Critical Hit.
 * @returns {{through: number, armorLoss: number, lowClass: boolean, gap: number}}
 */
function armorSoak({kind, weaponClass, targetClass, ar, damage, base, hits, critical, piercing, perVolley}) {
  const gap = targetClass - (kind === "ap" ? piercing || 1 : 0) - weaponClass;
  const lowClass = kind !== "hand" && gap > 0;
  const startAR = ar;
  let through = 0;
  for ( let i = 0; i < hits; i++ ) {
    const over = Math.max(0, damage - ar);
    if ( kind === "hand" || lowClass ) {
      // Nothing gets past armor of a higher Class, except as blunt force (not for armor-piercing rounds).
      if ( kind ) through += kind === "ap" ? 0 : over;
    } else if ( kind === "blunt" ) {
      through += over;
      ar = Math.max(0, ar - (critical ? damage : over));
    } else if ( kind === "ap" ) {
      if ( targetClass <= weaponClass ) { through += damage; ar = Math.max(0, ar - 1); }
      else ar = Math.max(0, ar - damage);
    } else {
      through += over;
      ar = Math.max(0, ar - damage);
    }
  }
  if ( lowClass && critical ) ar = Math.max(0, ar - perVolley * glance(base, gap));
  return {through, armorLoss: startAR - ar, lowClass, gap};
}

/**
 * What a hit does.
 * @param {object} p
 * @param {object|null} p.weapon  `{kind, damage, class, quality, loaded, damageType}`; null for unarmed (damage is HTH).
 * @param {number} p.hth          The character's HTH damage (used unarmed).
 * @param {number} p.strengthDM   The character's Strength DM (added to melee).
 * @param {string} p.mode
 * @param {number} p.fired        Rounds fired.
 * @param {object} p.outcome      The result's `attack` figures: `{unarmored, armored, blunt}` multipliers.
 * @param {{ar: number, class: number}} p.target  The Armor Rating at the place hit and the Armor Class there (0: none).
 * @param {{burst?: number, auto?: number}} [p.hits]  Rounds that can hit in a Burst / Full-Auto before the multiplier.
 * @returns {object}
 *   `damage`: the whole attack as it is dealt; `each` / `hits`; `armored`; `through`: what gets past the armor (only
 *   when armored); `armorLoss`: AR the armor loses; `lowClass`: the armor is a higher Class than the weapon.
 */
export function attackDamage({weapon, hth, strengthDM, mode, fired, outcome, target, hits: hitLimits = {}}) {
  const unarmed = !weapon;
  const gun = weapon?.kind === "gun";
  const type = unarmed ? "Blunt" : gun ? "Ballistic" : weapon.damageType;
  const ammo = gun ? ammoKey(weapon.loaded) : "";
  const targetAR = Number(target.ar) || 0;
  const targetClass = Number(target.class) || 0;
  const armored = targetAR > 0 && !(ammo === "Flechette" && targetClass < 4) && ammo !== "Gauss";
  const blunt = type === "Blunt";
  const multiplier = armored ? (blunt ? outcome.blunt : outcome.armored) : outcome.unarmored;

  let base = unarmed ? hth : weapon.damage + (gun ? AMMO_DAMAGE[ammo] || 0 : strengthDM) + (weapon?.club ? 0 : qualityRow(weapon.quality).damage);
  if ( ammo === "SP" && armored ) base -= 1;
  const weaponOwn = base - (unarmed || gun ? 0 : strengthDM);
  const minimumApplied = base < 1;
  base = Math.max(1, base);

  const automatic = mode === "burst" || mode === "auto";
  let hits = 1;
  if ( gun && mode === "burst" ) hits = Math.max(1, Math.min(fired, Math.floor((hitLimits.burst || DEFAULT_BURST_HITS) * multiplier)));
  if ( gun && mode === "auto" ) hits = Math.max(1, Math.min(fired, Math.floor((hitLimits.auto || DEFAULT_AUTO_HITS) * multiplier)));
  const each = automatic ? base : Math.round(base * multiplier);
  const result = {
    type, base, weaponOwn, minimumApplied, multiplier, armored, hits, each, damage: each * hits,
    through: null, armorLoss: 0, lowClass: false, classGap: 0, weaponClass: 0
  };

  if ( armored && result.damage ) {
    const weaponClass = unarmed ? 0 : armorClassLevel(weapon.class) + (VIBRO_EDGE.test(weapon.name || "") ? 1 : 0);
    const piercing = ammo === "APFSDS" ? 2 : /^AP/.test(ammo) ? 1 : 0;
    const kind = unarmed ? "hand" : blunt ? "blunt" : piercing ? "ap" : "";
    const soak = armorSoak({
      kind, weaponClass, targetClass, ar: targetAR, damage: each, base, hits,
      critical: outcome.key === "criticalHit", piercing, perVolley: automatic ? Math.max(1, Math.min(hits, hitLimits[mode] || (mode === "auto" ? DEFAULT_AUTO_HITS : DEFAULT_BURST_HITS))) : 1
    });
    result.through = soak.through;
    result.armorLoss = soak.armorLoss;
    result.lowClass = soak.lowClass;
    result.classGap = soak.gap;
    result.weaponClass = weaponClass;
  }
  return result;
}

/** The HP a hit costs the target: what gets past armor, or the whole damage if there was none to stop it. */
export const hitPoints = damage => damage.armored ? (damage.through ?? 0) : damage.damage;

/**
 * What a bad miss does to the weapon (or tool) in hand. Only firearms and tools can jam.
 * @param {object} outcome  The result's `attack` figures: `{key, wear, jam}`.
 * @param {"gun"|"melee"|"tool"} what
 * @returns {{levels: number, event: "none"|"jam"|"drop"|"toss"|"fling", jam: number, orJams: boolean, hardJam: boolean, orMisfires: boolean, misfire: boolean}}
 *   `levels`: Condition Levels lost. `event`: what happens; for drop, toss and fling `orJams` says it may jam too.
 */
export function attackMishap(outcome, what = "gun") {
  const result = {levels: 0, event: "none", jam: 0, orJams: false, hardJam: false, orMisfires: false, misfire: outcome.key === "flingOrMisfire"};
  if ( !outcome.wear ) return result;
  const jams = !!outcome.jam && (what === "gun" || what === "tool");
  const critical = outcome.key === "criticalFailure";
  result.levels = outcome.wear;
  if ( critical ) return result;
  if ( outcome.wear === 1 ) {
    if ( jams ) Object.assign(result, {event: "jam", jam: outcome.jam});
    return result;
  }
  result.event = {2: "drop", 3: "toss", 4: "fling"}[outcome.wear];
  if ( jams ) Object.assign(result, {orJams: true, jam: outcome.jam, hardJam: outcome.wear === 3});
  else if ( outcome.wear === 4 && what === "gun" ) result.orMisfires = true;
  return result;
}

/**
 * Put rounds from the reserve into a magazine.
 * @returns {{loaded: number, rounds: number, reserve: number, message: "full"|"none"|null}}
 */
export function reload({rounds, capacity, reserve}) {
  const room = capacity - rounds;
  const n = Math.min(room, reserve);
  if ( !room ) return {loaded: 0, rounds, reserve, message: "full"};
  if ( !n ) return {loaded: 0, rounds, reserve, message: "none"};
  return {loaded: n, rounds: rounds + n, reserve: reserve - n, message: null};
}

/**
 * The skill to roll with when the character has none that fits: a punch uses Brawling, a firearm Civilian Firearms
 * Training (Heavy Weapons Training for a heavy weapon), and a melee weapon its first listed skill. It is rolled untrained.
 */
export function untrainedAttackSkill(weapon) {
  if ( !weapon ) return "Brawling";
  if ( weapon.kind === "gun" ) return weapon.skills.includes(HEAVY_WEAPON_SKILL) ? HEAVY_WEAPON_SKILL : GUN_SKILLS[1];
  return weapon.skills[0] ?? "Brawling";
}

/** The nearest range band an attack can start at: guns from Close, everything else at hand. */
export const defaultRange = weapon => weapon?.kind === "gun" ? 2 : 1;
