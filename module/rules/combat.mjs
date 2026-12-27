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
    if ( !weapon.thrown ) error = "cannotThrow";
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
 *   when armored); `armorLoss`: AR the armor loses; `noEffect`: the weapon's Class is too low to hurt this armor.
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

  let base = unarmed ? hth : weapon.damage + (gun ? AMMO_DAMAGE[ammo] || 0 : strengthDM) + qualityRow(weapon.quality).damage;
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
    through: null, armorLoss: 0, noEffect: false
  };

  if ( armored && result.damage ) {
    const weaponClass = unarmed ? 0 : armorClassLevel(weapon.class);
    const piercing = ammo === "APFSDS" ? 2 : /^AP/.test(ammo) ? 1 : 0;
    const effectiveClass = Math.max(0, targetClass - piercing);
    let through = 0, loss = 0, ar = targetAR;
    for ( let i = 0; i < hits; i++ ) {
      if ( unarmed ) through += Math.max(0, each - ar);
      else if ( blunt ) {
        const x = Math.max(0, each - ar);
        through += x; loss += x; ar = Math.max(0, ar - x);
      } else if ( piercing && effectiveClass <= weaponClass && targetClass <= weaponClass ) {
        through += each; loss += 1; ar = Math.max(0, ar - 1);
      } else if ( piercing && effectiveClass <= weaponClass ) {
        loss += each; ar = Math.max(0, ar - each);
      } else if ( targetClass > weaponClass ) {
        // The armor stops it.
      } else {
        const x = Math.max(0, each - ar);
        through += x; loss += x; ar = Math.max(0, ar - x);
      }
    }
    result.through = through;
    result.armorLoss = Math.min(targetAR, loss);
    result.noEffect = !unarmed && !blunt && targetClass > weaponClass && effectiveClass > weaponClass;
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
