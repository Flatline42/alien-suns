import {STARTER_SKILLS} from "../config/rules.mjs";
import {performCheck} from "../rolls/check.mjs";
import {rollAdvancement, rollRecovery} from "../rolls/advancement.mjs";
import {STORED_ATTRIBUTES} from "../config/rules.mjs";
import {applyStress} from "../rolls/engine.mjs";

/** The Alien Suns Actor document. */
export default class AlienSunActor extends Actor {

  /** Pain currently applied to rolls (reduces the target number). */
  get pain() {
    return this.system.pain ?? 0;
  }

  /** @inheritDoc */
  async _onCreate(data, options, userId) {
    await super._onCreate(data, options, userId);
    // Only the creating user seeds the starter skills, and not when the actor is imported or duplicated with items.
    if ( game.user.id !== userId || this.items.size || !["character", "npc"].includes(this.type) ) return;
    const skills = STARTER_SKILLS.map(({name, ...system}) => ({name, type: "skill", img: "icons/svg/d20-grey.svg", system}));
    await this.createEmbeddedDocuments("Item", skills);
  }

  /**
   * Roll a check against an attribute.
   * @param {string} key  Attribute key, e.g. "str".
   */
  rollAttribute(key) {
    return performCheck(this, {attributeKey: key});
  }

  /**
   * Roll a check against a skill.
   * @param {Item} skill
   */
  rollSkill(skill) {
    return performCheck(this, {skill});
  }

  /** Roll improvement for every skill marked for advancement, then clear the marks. */
  rollSkillAdvancement() {
    return rollAdvancement(this);
  }

  /** Roll recovery for every depleted attribute. */
  rollAttributeRecovery() {
    return rollRecovery(this);
  }

  /** Keys of attributes with depleted points. */
  get depletedAttributes() {
    return STORED_ATTRIBUTES.filter(k => this.system.attributes[k].spent > 0);
  }

  /**
   * Add (or, with a negative number, remove) stress. Stress stays between 0 and 100.
   * @param {number} delta
   * @returns {Promise<{value: number, breakingPoint: boolean}>}  The new stress value, and whether it just reached 100.
   */
  async applyStress(delta) {
    const result = applyStress(this.system.stress.value, delta);
    await this.update({"system.stress.value": result.value});
    return result;
  }

  /**
   * Spend points of one or more attributes as a bonus to a roll. Spent points stay depleted until recovered.
   * @param {Object<string, number>} points  Points to spend per attribute key.
   */
  async spendAttributes(points) {
    const update = {};
    for ( const [key, n] of Object.entries(points) ) {
      if ( n ) update[`system.attributes.${key}.spent`] = this.system.attributes[key].spent + n;
    }
    if ( Object.keys(update).length ) await this.update(update);
  }
}
