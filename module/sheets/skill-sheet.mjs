import {ATTRIBUTES} from "../config/rules.mjs";

const {HandlebarsApplicationMixin} = foundry.applications.api;
const {ItemSheetV2} = foundry.applications.sheets;

/** Sheet for editing a single skill. */
export default class SkillSheet extends HandlebarsApplicationMixin(ItemSheetV2) {

  /** @inheritDoc */
  static DEFAULT_OPTIONS = {
    classes: ["alien-suns", "item-sheet"],
    position: {width: 460, height: "auto"},
    form: {submitOnChange: true}
  };

  /** @inheritDoc */
  static PARTS = {
    sheet: {template: "systems/alien-suns/templates/item/skill-sheet.hbs"}
  };

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const system = this.document.system;
    context.system = system;
    // The attribute can be changed among the ones the skill list offers (any, for a custom skill).
    context.attributes = Object.fromEntries(system.attributeChoices.map(k => [k, `ALIENSUN.Attribute.${k}`]));
    context.abbr = ATTRIBUTES[system.attribute]?.abbr;
    return context;
  }
}
