import {CONDITIONS, QUALITIES} from "../config/rules.mjs";

const {HandlebarsApplicationMixin} = foundry.applications.api;
const {ItemSheetV2} = foundry.applications.sheets;

/** Sheet for one Enhancement. */
export default class EnhancementSheet extends HandlebarsApplicationMixin(ItemSheetV2) {

  /** @inheritDoc */
  static DEFAULT_OPTIONS = {
    classes: ["alien-suns", "item-sheet", "gear-sheet"],
    position: {width: 520, height: "auto"},
    form: {submitOnChange: true}
  };

  /** @inheritDoc */
  static PARTS = {
    sheet: {template: "systems/alien-suns/templates/item/enhancement-sheet.hbs"}
  };

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.system = this.document.system;
    context.qualities = Object.fromEntries(QUALITIES.map(q => [q.key, `ALIENSUN.Quality.${q.key}`]));
    context.conditions = Object.fromEntries(CONDITIONS.map(c => [c.key, `ALIENSUN.Condition.${c.key}`]));
    context.skills = this.document.system.skills.join(", ");
    return context;
  }

  /** @inheritDoc */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    if ( data.system && "skills" in data.system ) data.system.skills = String(data.system.skills).split(",").map(s => s.trim()).filter(Boolean);
    return data;
  }
}
