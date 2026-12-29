import {ATTRIBUTES} from "../config/rules.mjs";

const {HandlebarsApplicationMixin} = foundry.applications.api;
const {ItemSheetV2} = foundry.applications.sheets;

/** Sheet for editing a single talent: its rating, the attribute it is rolled with, and its texts. */
export default class TalentSheet extends HandlebarsApplicationMixin(ItemSheetV2) {

  /** @inheritDoc */
  static DEFAULT_OPTIONS = {
    classes: ["alien-suns", "item-sheet"],
    position: {width: 520, height: "auto"},
    form: {submitOnChange: true}
  };

  /** @inheritDoc */
  static PARTS = {
    sheet: {template: "systems/alien-suns/templates/item/talent-sheet.hbs"}
  };

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.system = this.document.system;
    context.attributes = Object.fromEntries(Object.keys(ATTRIBUTES).map(k => [k, `ALIENSUN.Attribute.${k}`]));
    return context;
  }
}
