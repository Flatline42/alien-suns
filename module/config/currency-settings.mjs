import {currencyList, DEFAULT_CURRENCIES, round2} from "../rules/ledger.mjs";
import {SYSTEM_ID} from "./settings.mjs";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const {FormDataExtended} = foundry.applications.ux;

/** What the setting holds when the GM has changed nothing: the default currencies at their default rates. */
export const DEFAULT_CURRENCY_SETTING = {rates: {}, extra: []};

/** The currencies in play, from the world setting: the seven defaults at the GM's rates, then any the GM added. */
export function currencies() {
  let setting = DEFAULT_CURRENCY_SETTING;
  try { setting = game.settings.get(SYSTEM_ID, "currencies") ?? setting; } catch { /* settings not loaded yet */ }
  return currencyList(setting.rates ?? {}, setting.extra ?? []);
}

/** Whether any character holds or has used a currency. A currency like that cannot be removed. */
function inUse(key) {
  return game.actors.find(actor => actor.system.money
    && (actor.system.money.balances[key] || actor.system.money.entries.some(entry => entry.cur === key)));
}

/**
 * The GM's window for currencies: the value of each default currency in credits, and currencies of their own. Reached
 * from the system settings.
 */
export default class CurrencySettings extends HandlebarsApplicationMixin(ApplicationV2) {

  /** @inheritDoc */
  static DEFAULT_OPTIONS = {
    id: "alien-suns-currencies",
    tag: "form",
    classes: ["alien-suns", "currency-settings"],
    position: {width: 640, height: "auto"},
    window: {title: "ALIENSUN.Currency.Title", icon: "fa-solid fa-coins", resizable: true},
    form: {handler: CurrencySettings.#onSubmit, closeOnSubmit: true},
    actions: {addCurrency: CurrencySettings.#onAdd, removeCurrency: CurrencySettings.#onRemove, resetRates: CurrencySettings.#onReset}
  };

  /** @inheritDoc */
  static PARTS = {
    form: {template: "systems/alien-suns/templates/dialog/currency-settings.hbs"}
  };

  /** The values being edited. Kept here so that adding or removing a row does not lose what was typed. */
  #rates = null;
  #extra = null;

  #load() {
    if ( this.#rates ) return;
    const setting = game.settings.get(SYSTEM_ID, "currencies") ?? DEFAULT_CURRENCY_SETTING;
    this.#rates = {...setting.rates};
    this.#extra = (setting.extra ?? []).map(c => ({...c}));
  }

  /** Copy what is typed in the form into the working values. */
  #readForm() {
    this.#load();
    const data = foundry.utils.expandObject(new FormDataExtended(this.element).object);
    for ( const c of DEFAULT_CURRENCIES.slice(1) ) if ( data.rates && c.key in data.rates ) this.#rates[c.key] = Number(data.rates[c.key]);
    if ( data.extra ) this.#extra = Object.values(data.extra).map((c, i) => ({...this.#extra[i], ...c, before: !!c.before}));
  }

  /** @inheritDoc */
  async _prepareContext(options) {
    this.#load();
    return {
      defaults: DEFAULT_CURRENCIES.map(c => ({...c, rate: this.#rates[c.key] > 0 ? this.#rates[c.key] : c.rate, fixed: c.key === "cr"})),
      extra: this.#extra.map((c, index) => ({...c, index}))
    };
  }

  static async #onSubmit(event, form, formData) {
    this.#readForm();
    const keys = new Set(DEFAULT_CURRENCIES.map(c => c.key));
    const extra = this.#extra.filter(c => c.name?.trim()).map(c => {
      let key = String(c.key || "");
      // A new currency gets a key made of its name, that no other currency has.
      if ( !key ) {
        const base = c.name.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12) || "coin";
        key = base;
        for ( let i = 2; keys.has(key); i++ ) key = `${base}${i}`;
      }
      keys.add(key);
      return {key, name: c.name.trim(), symbol: String(c.symbol || "\u00a4").trim() || "\u00a4", rate: round2(c.rate), before: !!c.before};
    });
    const rates = Object.fromEntries(Object.entries(this.#rates).filter(([key, rate]) => key !== "cr" && rate > 0).map(([key, rate]) => [key, round2(rate)]));
    await game.settings.set(SYSTEM_ID, "currencies", {rates, extra});
  }

  static #onAdd() {
    this.#readForm();
    this.#extra.push({key: "", name: "", symbol: "\u00a4", rate: 1, before: false});
    return this.render();
  }

  static #onRemove(event, target) {
    this.#readForm();
    const currency = this.#extra[Number(target.dataset.index)];
    const user = currency?.key && inUse(currency.key);
    if ( user ) return ui.notifications.warn(game.i18n.format("ALIENSUN.Currency.InUse", {name: user.name}));
    this.#extra.splice(Number(target.dataset.index), 1);
    return this.render();
  }

  static #onReset() {
    this.#rates = {};
    return this.render();
  }
}
