import {
  ATTRIBUTES, GUN_SKILLS, LOCATIONS, RANGE_BANDS, SKILL_MAX, SPEND_MAX_PER_ROLL, UNTRAINED_SKILL_LEVEL
} from "../config/rules.mjs";
import {automaticHits} from "../config/settings.mjs";
import {bestAttribute, loadSkills} from "../data/library.mjs";
import {
  attackDamage, attackMishap, attackModifiers, attackSkillNames, bestAttackSkill, clubWeapon, defaultRange, hitPoints,
  isClubbed, untrainedAttackSkill
} from "../rules/combat.mjs";
import {hitLocation} from "../rules/body.mjs";
import {wearCondition} from "../rules/gear.mjs";
import {difficultyMod, resolveRoll, spendableAttributes, targetNumber} from "./engine.mjs";
import {rollD100} from "./check.mjs";
import {promptAttackDialog} from "./attack-dialog.mjs";
import {rollBreak} from "./stress.mjs";
import {mishapLines} from "./mishap.mjs";
import {postRollCard} from "./roll-card.mjs";

const t = key => game.i18n.localize(key);
const f = (key, data) => game.i18n.format(key, data);
const CLOSE_QUARTERS_SKILL = GUN_SKILLS[2];
const CLUB_LEVEL = 50;
const CLASS_NAMES = ["None", "I", "II", "III", "IV", "V", "VI", "VII"];

/** A weapon item in the shape the combat rules read. */
function weaponInfo(item) {
  const s = item.system;
  return {
    name: item.name, kind: s.kind, size: s.size, thrown: s.thrown, ranges: [...s.ranges], condition: s.condition, loaded: s.loaded,
    rounds: s.magazine.value, damage: s.damage, class: s.class, quality: s.quality, damageType: s.damageType,
    skills: [...s.skills]
  };
}

/**
 * Make an attack: ask how, roll, work out the damage, wear the weapon and use the ammunition, and post the card.
 * @param {Actor} actor
 * @param {Item|null} item  A weapon item, or null to attack unarmed.
 */
export async function performAttack(actor, item = null) {
  const system = actor.system;
  const weapon = item ? weaponInfo(item) : null;
  const gun = weapon?.kind === "gun";
  const weaponName = item?.name ?? t("ALIENSUN.Attack.Unarmed");
  const tier = system.stressTier;

  // The skills that fit. With none, the attack is made untrained.
  const names = attackSkillNames(weapon);
  const closeQuarters = actor.items.find(i => i.type === "skill" && i.name === CLOSE_QUARTERS_SKILL)?.system.level ?? 0;
  // A gun can also be swung: Melee skills, and Weapons skills that are not ranged ones, then strike with it.
  const swings = i => gun && i.type === "skill" && isClubbed({weapon, skill: {name: i.name, category: i.system.category}});
  const owned = actor.items.filter(i => i.type === "skill" && (names.includes(i.name) || swings(i)));
  const skillInfo = (id, name, level, attribute, social, untrained = false, category = "") => {
    const a = system.attributes[attribute];
    return {id, name, level, attribute, abbr: ATTRIBUTES[attribute].abbr, active: a.active, dm: a.dm, social, untrained, category};
  };
  let skills = owned.filter(i => names.includes(i.name))
    .map(i => skillInfo(i.id, i.name, i.system.level, i.system.attribute, i.system.social, false, i.system.category));
  if ( !skills.length ) {
    const name = untrainedAttackSkill(weapon);
    const entry = (await loadSkills()).find(s => s.n === name);
    skills = [skillInfo("untrained", name, UNTRAINED_SKILL_LEVEL, entry ? bestAttribute(entry, actor) : "dex", false, true)];
  }
  skills.push(...owned.filter(swings).map(i => skillInfo(i.id, i.name, i.system.level, i.system.attribute, i.system.social, false, i.system.category)));
  const best = bestAttackSkill(skills.map(s => ({name: s.name, level: s.level, dm: s.dm, id: s.id})), weapon);
  const chosenId = best?.id ?? skills[0].id;
  skills.forEach(s => { s.selected = s.id === chosenId; });

  // Points that can be spent, by skill.
  const spendTable = new Map();
  for ( const s of skills ) {
    for ( const key of spendableAttributes(s.attribute, s.social) ) {
      const a = system.attributes[key];
      const row = spendTable.get(key) ?? {
        key, abbr: ATTRIBUTES[key].abbr, name: t(`ALIENSUN.Attribute.${key}`), active: a.active, dm: a.dm, skills: []
      };
      row.skills.push(s.id);
      spendTable.set(key, row);
    }
  }
  const spendAttributes = [...spendTable.values()].map(r => ({...r, forSkills: r.skills.join(" ")}));

  // Ranges, fire modes and what is being attacked.
  const bands = gun ? RANGE_BANDS : RANGE_BANDS.slice(0, 4);
  const start = defaultRange(weapon);
  const ranges = bands.map((band, i) => {
    const modifier = gun ? weapon.ranges[i] : undefined;
    const note = !gun ? "" : modifier == null ? ` \u2014 ${t("ALIENSUN.Attack.OutOfRange")}` : ` (${modifier >= 0 ? "+" : ""}${modifier})`;
    return {i, label: t(`ALIENSUN.Range.${band}`) + note, selected: i === start};
  });
  const modes = gun ? ["single", ...(item.system.automatic ? ["semi", "burst", "auto"] : []), ...(closeQuarters >= CLUB_LEVEL ? ["club"] : [])]
    .map(key => ({key, label: t(`ALIENSUN.Attack.Mode_${key}`)})) : [];
  // The "strike with the weapon" mode only holds with the Close Quarters skill; with any other skill the gun is fired normally.
  const modeFor = (skill, mode) => mode === "club" && !isClubbed({weapon, skill, mode, closeQuarters}) ? "single" : mode;
  const heldWith = (skill, mode) => isClubbed({weapon, skill, mode, closeQuarters}) ? clubWeapon(weapon) : weapon;
  const targetActor = game.user.targets.first()?.actor ?? null;

  const choice = await promptAttackDialog({
    actor, weaponName, gun, modes, ranges, skills, spendAttributes, spendMax: SPEND_MAX_PER_ROLL, pain: actor.pain,
    locations: LOCATIONS.map((key, index) => ({index, label: t(`ALIENSUN.Location.${key}`)})),
    classes: CLASS_NAMES, target: targetActor ? {name: targetActor.name} : null,
    stressDice: tier.dice, stressBreakMin: tier.breakMin, stressFails: tier.failsOnBreak,
    stressTierLabel: t(`ALIENSUN.StressTier.${tier.key}`),
    clubbed: ({skill, mode}) => isClubbed({weapon, skill, mode, closeQuarters}),
    modifiers: ({range, mode, skill}) => attackModifiers({weapon: heldWith(skill, mode), range, mode: modeFor(skill, mode)})
  });
  if ( !choice ) return null;

  // A gun swung with a Melee skill is a club: nothing is fired and it does blunt damage.
  const mode = modeFor(choice.skill, choice.mode);
  const clubbed = isClubbed({weapon, skill: choice.skill, mode, closeQuarters});
  const held = heldWith(choice.skill, mode);
  const shooting = gun && !clubbed;
  const mods = attackModifiers({weapon: held, range: choice.range, mode});
  if ( mods.error ) return ui.notifications.warn(t(`ALIENSUN.Attack.Error.${mods.error}`));
  const skill = choice.skill;
  const attackSum = mods.parts.reduce((sum, p) => sum + p.value, 0);
  const spend = Object.values(choice.spend).reduce((a, b) => a + b, 0);
  const target = targetNumber({
    base: skill.level, dm: skill.dm, difficulty: difficultyMod(choice.difficulty), modifiers: choice.modifiers,
    spend, pain: actor.pain
  });
  target.total += attackSum;

  // What damage will use is read before points are spent: the DM for a roll is the one from before spending.
  const strengthDM = system.attributes.str.dm;
  const hth = system.derived.hth;

  const spentList = spendAttributes.filter(a => choice.spend[a.key]).map(a => ({abbr: a.abbr, points: choice.spend[a.key], before: a.active}));
  if ( spend ) await actor.spendAttributes(choice.spend);

  const {roll, d100, stressDice} = await rollD100(tier);
  const result = resolveRoll(target.total, d100, {stressDice, tier});
  const outcome = result.attack;
  const rolls = [roll];
  const lines = [];
  const breakResult = result.break.count ? await rollBreak(actor, result.break.count, rolls) : null;

  // Ammunition.
  if ( clubbed ) lines.push(t("ALIENSUN.Attack.Struck"));
  if ( shooting ) {
    const left = Math.max(0, weapon.rounds - mods.rounds);
    await item.update({"system.magazine.value": left});
    lines.push(f("ALIENSUN.Attack.Fired", {n: mods.rounds, left, max: item.system.magazine.max}));
  }

  // Damage.
  let damage = null, apply = null;
  if ( result.success ) {
    let location;
    if ( choice.location === "roll" ) {
      const locationRoll = await new Roll("1d10").evaluate();
      rolls.push(locationRoll);
      location = hitLocation(locationRoll.total);
    } else location = Number(choice.location);
    const key = LOCATIONS[location];
    const armor = targetActor
      ? {ar: targetActor.system.armor.ar[location], class: targetActor.system.armor.class[location]}
      : {ar: choice.targetAR, class: choice.targetClass};
    damage = attackDamage({weapon: held, hth, strengthDM, mode: clubbed ? "single" : mode, fired: mods.rounds, outcome, target: armor, hits: automaticHits()});
    damage.location = t(`ALIENSUN.Location.${key}`);
    damage.locationKey = key;
    damage.targetAR = armor.ar;
    damage.targetClass = CLASS_NAMES[armor.class] ?? "";
    damage.hp = hitPoints(damage);
    if ( damage.hp > 0 || damage.armorLoss > 0 ) {
      apply = targetActor ? {targetUuid: targetActor.uuid, targetName: targetActor.name, location: key, hp: damage.hp, armorLoss: damage.armorLoss} : null;
    }
  }

  // What a bad result does to the weapon.
  const mishap = attackMishap(outcome, shooting ? "gun" : "melee");
  if ( item && mishap.levels ) {
    const worn = wearCondition(weapon.condition, mishap.levels);
    if ( worn !== weapon.condition ) {
      await item.update({"system.condition": worn});
      lines.push(f("ALIENSUN.Attack.WeaponWorn", {weapon: item.name, condition: t(`ALIENSUN.Condition.${worn}`)}));
    }
  }
  lines.push(...await mishapLines(mishap, "weapon", rolls));

  // A failed attack marks the skill for improvement.
  const real = owned.find(i => i.id === skill.id);
  const marked = !!real && !result.success && !real.system.marked && real.system.level < SKILL_MAX;
  if ( marked ) await real.update({"system.marked": true});

  await postRollCard({
    actor, roll: rolls, result, target, label: weaponName, attributeKey: skill.attribute, isSkill: true,
    difficulty: choice.difficulty, spentList, marked, breakResult,
    attack: {
      skill: skill.name, untrained: skill.untrained, parts: mods.parts.map(p => ({label: t(`ALIENSUN.Attack.Part.${p.key}`), value: p.value})),
      outcome: t(`ALIENSUN.Attack.Outcome.${outcome.key}`), lines, damage, apply, stress: outcome.stress, mode
    }
  });
  return {result, damage};
}
