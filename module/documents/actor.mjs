import {LOCATIONS} from "../config/rules.mjs";
import {starterGearData, starterSkillData} from "../data/library.mjs";
import {bleedRound} from "../rules/body.mjs";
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
    await this.createEmbeddedDocuments("Item", [...await starterSkillData(this), ...await starterGearData()]);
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
   * Take HP damage at a hit location (or, with a negative number, heal it). HP lost never goes below zero.
   * @param {string} location  A key from LOCATIONS.
   * @param {number} amount
   */
  async damageLocation(location, amount) {
    const path = `system.damage.${location}`;
    const lost = Math.max(0, foundry.utils.getProperty(this, path) + amount);
    await this.update({[path]: lost});
  }

  /**
   * One round of bleeding: each location with a Bleed N fills N Bleed Boxes and stops after N rounds.
   * Posts a chat message saying what happened.
   * @returns {Promise<ChatMessage|null>}
   */
  async rollBleed() {
    const {bleed} = this.system;
    const state = {
      boxes: bleed.boxes,
      bleed: LOCATIONS.map(key => bleed.rate[key]),
      rounds: LOCATIONS.map(key => bleed.rounds[key])
    };
    const next = bleedRound(state);
    if ( !next.events.length ) {
      ui.notifications.info(game.i18n.localize("ALIENSUN.Body.NotBleeding"));
      return null;
    }
    const update = {"system.bleed.boxes": next.boxes};
    LOCATIONS.forEach((key, i) => {
      update[`system.bleed.rate.${key}`] = next.bleed[i];
      update[`system.bleed.rounds.${key}`] = next.rounds[i];
    });
    await this.update(update);
    const lines = next.events.map(e => game.i18n.format(e.stopped ? "ALIENSUN.Body.BleedStopped" : "ALIENSUN.Body.BleedLine", {
      location: game.i18n.localize(`ALIENSUN.Location.${e.location}`), n: e.n, boxes: e.boxes,
      stage: game.i18n.localize(`ALIENSUN.Body.Stage.${e.stage}`)
    }));
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({actor: this}),
      content: `<div class="alien-suns bleed-card"><h3>${game.i18n.localize("ALIENSUN.Body.BleedRound")}</h3><ul>${lines.map(l => `<li>${foundry.utils.escapeHTML(l)}</li>`).join("")}</ul></div>`
    });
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
