import {CONTACT_KINDS, CONTACT_STATES, NPC_ATTRIBUTES} from "../config/rules.mjs";

const {HandlebarsApplicationMixin} = foundry.applications.api;
const {ItemSheetV2} = foundry.applications.sheets;

/** Sheet for a Bond, Contact, Ally or Enemy. */
export default class ContactSheet extends HandlebarsApplicationMixin(ItemSheetV2) {

  /** @inheritDoc */
  static DEFAULT_OPTIONS = {
    classes: ["alien-suns", "item-sheet", "contact-sheet"],
    position: {width: 600, height: "auto"},
    form: {submitOnChange: true}
  };

  /** @inheritDoc */
  static PARTS = {
    sheet: {template: "systems/alien-suns/templates/item/contact-sheet.hbs"}
  };

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const system = this.document.system;
    const choices = (list, prefix) => Object.fromEntries(list.map(key => [key, `ALIENSUN.Contact.${prefix}_${key}`]));
    context.system = system;
    context.kinds = choices(CONTACT_KINDS, "Kind");
    context.states = choices(CONTACT_STATES, "State");
    context.isBond = system.kind === "Bond";
    context.lost = system.status !== "Living";
    context.npcAttributes = NPC_ATTRIBUTES.map(key => ({key, label: game.i18n.localize(`ALIENSUN.Contact.Attr_${key}`), value: system.npc.attributes[key]}));
    return context;
  }
}
