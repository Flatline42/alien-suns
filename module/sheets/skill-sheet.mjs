import {ATTRIBUTES, SKILL_CATEGORIES} from "../config/rules.mjs";

const {HandlebarsApplicationMixin} = foundry.applications.api;
const {ItemSheetV2} = foundry.applications.sheets;

/** Sheet for editing a single skill. */
export default class SkillSheet extends HandlebarsApplicationMixin(ItemSheetV2) {

  /** @inheritDoc */
  static DEFAULT_OPTIONS = {
    classes: ["alien-suns", "item-sheet"],
    position: {width: 420, height: "auto"},
    form: {submitOnChange: true}
  };

  /** @inheritDoc */
  static PARTS = {
    sheet: {template: "systems/alien-suns/templates/item/skill-sheet.hbs"}
  };

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.system = this.document.system;
    context.categories = Object.fromEntries(SKILL_CATEGORIES.map(c => [c, `ALIENSUN.Group.${c}`]));
    context.attributes = Object.fromEntries(Object.keys(ATTRIBUTES).map(k => [k, `ALIENSUN.Attribute.${k}`]));
    return context;
  }
}
