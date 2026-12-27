import {CONDITIONS, LOCATIONS, QUALITIES, RANGE_BANDS} from "../config/rules.mjs";

const {HandlebarsApplicationMixin} = foundry.applications.api;
const {ItemSheetV2} = foundry.applications.sheets;

/** Sheet for a weapon, a piece of armor or any other item. One sheet; the parts shown depend on the type. */
export default class GearSheet extends HandlebarsApplicationMixin(ItemSheetV2) {

  /** @inheritDoc */
  static DEFAULT_OPTIONS = {
    classes: ["alien-suns", "item-sheet", "gear-sheet"],
    position: {width: 560, height: "auto"},
    form: {submitOnChange: true}
  };

  /** @inheritDoc */
  static PARTS = {
    sheet: {template: "systems/alien-suns/templates/item/gear-sheet.hbs"}
  };

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const item = this.document;
    const system = item.system;
    const loc = key => game.i18n.localize(`ALIENSUN.Location.${key}`);
    context.system = system;
    context.isWeapon = item.type === "weapon";
    context.isGun = context.isWeapon && system.isGun;
    context.isMelee = context.isWeapon && !system.isGun;
    context.isArmor = item.type === "armor";
    context.qualities = Object.fromEntries(QUALITIES.map(q => [q.key, `ALIENSUN.Quality.${q.key}`]));
    context.conditions = Object.fromEntries(CONDITIONS.map(c => [c.key, `ALIENSUN.Condition.${c.key}`]));
    context.classes = Object.fromEntries(["0", "I", "II", "III", "IV", "V", "VI", "VII"].map(c => [c, c]));
    context.locations = LOCATIONS.map(key => ({key, label: loc(key)}));
    context.ranges = RANGE_BANDS.map((band, i) => ({
      i, band, label: game.i18n.localize(`ALIENSUN.Range.${band}`), value: system.ranges?.[i] ?? ""
    }));
    context.ammunition = system.ammunition?.join(", ") ?? "";
    context.skills = system.skills?.join(", ") ?? "";
    return context;
  }

  /** @inheritDoc */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    // Lists typed as text, and range modifiers where an empty box means "cannot be used at this range".
    const text = value => String(value).split(",").map(s => s.trim()).filter(Boolean);
    if ( data.system && "ammunition" in data.system ) data.system.ammunition = text(data.system.ammunition);
    if ( data.system && "skills" in data.system ) data.system.skills = text(data.system.skills);
    if ( data.system?.ranges ) {
      data.system.ranges = RANGE_BANDS.map((_, i) => {
        const v = data.system.ranges[i];
        return v === "" || v === null || v === undefined ? null : Math.trunc(Number(v));
      });
    }
    return data;
  }
}
