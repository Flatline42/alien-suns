import {LOCATIONS} from "../config/rules.mjs";
import {reload} from "../rules/combat.mjs";
import {spreadLayerDamage} from "../rules/gear.mjs";
import {performAttack} from "../rolls/attack.mjs";
import {starterGearData, starterSkillData} from "../data/library.mjs";
import {bleedRound} from "../rules/body.mjs";
import {performCheck} from "../rolls/check.mjs";
import {rollAdvancement, rollRecovery} from "../rolls/advancement.mjs";
import {STORED_ATTRIBUTES} from "../config/rules.mjs";
import {applyStress} from "../rolls/engine.mjs";
import {performSave} from "../rolls/save.mjs";
import {addEntry, correctBalance, editEntry, exchange, removeEntry} from "../rules/ledger.mjs";
import {currencies} from "../config/currency-settings.mjs";

/** The Alien Suns Actor document. */
export default class AlienSunActor extends Actor {

  /** Pain currently applied to rolls (reduces the target number). */
  get pain() {
    return this.system.pain ?? 0;
  }

  /**
   * A player character's token is linked to the actor, so damage, armor wear and the rest show on the sheet. An
   * unlinked token is a copy, and the sheet would not change. NPCs stay unlinked so each token is its own.
   * @inheritDoc
   */
  async _preCreate(data, options, user) {
    const allowed = await super._preCreate(data, options, user);
    if ( allowed === false ) return false;
    if ( this.type === "character" && foundry.utils.getProperty(data, "prototypeToken.actorLink") === undefined ) {
      this.updateSource({"prototypeToken.actorLink": true});
    }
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

  /** Make a Composure save against a source of stress. */
  rollSave() {
    return performSave(this);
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

  /* -------------------------------------------- */
  /*  Attacks, damage and ammunition              */
  /* -------------------------------------------- */

  /**
   * Make an attack. Asks how, rolls, wears the weapon, uses ammunition and posts the result.
   * @param {Item|null} [weapon]  A weapon item, or null to attack unarmed.
   */
  rollAttack(weapon = null) {
    return performAttack(this, weapon);
  }

  /** Rounds in reserve of one kind of ammunition. */
  ammoReserve(type) {
    return this.system.ammo.find(a => a.type === type)?.rounds ?? 0;
  }

  /** Set the rounds in reserve of one kind of ammunition. */
  async setAmmoReserve(type, rounds) {
    const list = this.system.ammo.map(a => ({type: a.type, rounds: a.rounds}));
    const entry = list.find(a => a.type === type);
    if ( entry ) entry.rounds = Math.max(0, rounds);
    else list.push({type, rounds: Math.max(0, rounds)});
    await this.update({"system.ammo": list});
  }

  /** Fill a gun's magazine from the reserve. */
  async reloadWeapon(weapon) {
    const gun = weapon.system;
    const type = gun.loaded;
    const done = reload({rounds: gun.magazine.value, capacity: gun.magazine.max, reserve: this.ammoReserve(type)});
    if ( done.message ) return ui.notifications.info(game.i18n.format(`ALIENSUN.Attack.Reload_${done.message}`, {weapon: weapon.name, type}));
    await weapon.update({"system.magazine.value": done.rounds});
    await this.setAmmoReserve(type, done.reserve);
    return this.#say(game.i18n.format("ALIENSUN.Attack.Reloaded", {
      weapon: weapon.name, n: done.loaded, type, reserve: done.reserve
    }));
  }

  /** Load a different kind of ammunition: the rounds in the gun go back to the reserve. */
  async changeAmmo(weapon, type) {
    const gun = weapon.system;
    if ( type === gun.loaded ) return;
    await this.setAmmoReserve(gun.loaded, this.ammoReserve(gun.loaded) + gun.magazine.value);
    await weapon.update({"system.loaded": type, "system.magazine.value": 0});
    return this.#say(game.i18n.format("ALIENSUN.Attack.AmmoChanged", {weapon: weapon.name, type}));
  }

  /**
   * Take damage at a location, and wear the armor that is worn there.
   * @param {object} p
   * @param {string} p.location   A key from LOCATIONS.
   * @param {number} p.hp         Hit points lost.
   * @param {number} [p.armorLoss]  AR the armor loses at the location.
   */
  async applyDamage({location, hp, armorLoss = 0}) {
    const update = {};
    if ( hp ) update[`system.damage.${location}`] = this.system.damage[location] + hp;
    if ( Object.keys(update).length ) await this.update(update);
    if ( armorLoss > 0 ) await this.wearArmor(location, armorLoss);
  }

  /**
   * Add to the damage the worn armor has taken at a location. The highest Class takes it first.
   * @param {string} location
   * @param {number} amount
   */
  async wearArmor(location, amount) {
    const worn = this.items.filter(i => i.type === "armor" && i.system.worn && i.system.rating[location] > 0);
    const layers = worn.map(i => ({id: i.id, class: i.system.class, ar: i.system.rating[location], damage: i.system.damage[location]}));
    const total = layers.reduce((sum, l) => sum + l.damage, 0) + amount;
    const next = spreadLayerDamage(layers, total);
    const updates = worn.filter(i => next[i.id] !== i.system.damage[location]).map(i => ({_id: i.id, [`system.damage.${location}`]: next[i.id]}));
    if ( updates.length ) await this.updateEmbeddedDocuments("Item", updates);
  }

  /**
   * Be hit for some damage. Worn armor takes off its AR, and what is left goes to the location; the armor wears by
   * what got through.
   * @param {string} location
   * @param {number} amount
   * @param {object} [options]
   * @param {boolean} [options.armor=true]  Whether worn armor protects. Off for damage that went through already.
   */
  async takeHit(location, amount, {armor = true} = {}) {
    const index = LOCATIONS.indexOf(location);
    const ar = armor ? this.system.armor.ar[index] : 0;
    const through = Math.max(0, amount - ar);
    const lines = [];
    if ( ar ) lines.push(game.i18n.format("ALIENSUN.Attack.ArmorStops", {
      ar, location: game.i18n.localize(`ALIENSUN.Location.${location}`), through
    }));
    await this.applyDamage({location, hp: through, armorLoss: ar ? through : 0});
    const body = this.system.body.locations[index];
    lines.push(game.i18n.format("ALIENSUN.Attack.LocationState", {
      location: game.i18n.localize(`ALIENSUN.Location.${location}`), left: body.left, max: body.max,
      pain: game.i18n.localize(`ALIENSUN.Pain.${body.painKey}`)
    }));
    return this.#say(lines);
  }

  /** Post a few lines to chat as this actor. */
  #say(lines) {
    const list = [lines].flat();
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({actor: this}),
      content: `<div class="alien-suns bleed-card"><ul>${list.map(l => `<li>${foundry.utils.escapeHTML(l)}</li>`).join("")}</ul></div>`
    });
  }

  /* -------------------------------------------- */
  /*  Money                                       */
  /* -------------------------------------------- */

  /**
   * Change the money book with one of the functions in rules/ledger.mjs and save the result. The function is given a
   * plain copy of the book, and what it returns is passed back.
   */
  async #changeMoney(change) {
    const {balances, entries} = foundry.utils.deepClone(this.system.money);
    const book = {balances: {...balances}, entries: entries.map(e => ({...e}))};
    const result = change(book, {date: this.system.date});
    await this.update({"system.money.balances": book.balances, "system.money.entries": book.entries});
    return result;
  }

  /** Add an income or expense (`{what, cat, dir, amount, cur}`) and move the money. */
  addLedgerEntry(entry) {
    return this.#changeMoney((book, options) => addEntry(book, entry, options));
  }

  /** Remove an entry from the ledger, by its place in the list, and give the money back. */
  removeLedgerEntry(index) {
    return this.#changeMoney(book => removeEntry(book, index));
  }

  /** Change one field of an entry and move the money to match. */
  editLedgerEntry(index, field, value) {
    return this.#changeMoney(book => editEntry(book, index, field, value));
  }

  /** Set a balance by hand. The difference is kept in the ledger as a correction. */
  setBalance(key, value) {
    return this.#changeMoney((book, options) => correctBalance(book, key, value, options));
  }

  /** Change money from one currency to another at the current rates, less the fee (percent). Returns what was got. */
  exchangeMoney(amount, from, to, fee = 0) {
    return this.#changeMoney((book, options) => exchange(book, currencies(), amount, from, to, options, fee));
  }
}
