import CurrencySettings from "./currency-settings.mjs";
import {BUILD_FORMULAS, DEFAULT_AUTO_HITS, DEFAULT_BURST_HITS, DEFAULT_BUILD_FORMULA} from "./rules.mjs";

export const SYSTEM_ID = "alien-suns";

/** World settings the GM can change. */
export function registerSettings() {
  game.settings.register(SYSTEM_ID, "buildFormula", {
    name: "ALIENSUN.Settings.BuildFormula",
    hint: "ALIENSUN.Settings.BuildFormulaHint",
    scope: "world", config: true, type: String, default: DEFAULT_BUILD_FORMULA,
    choices: Object.fromEntries(BUILD_FORMULAS.map(f => [f, `ALIENSUN.Settings.BuildFormula_${f}`])),
    onChange: () => {
      for ( const actor of game.actors ) { actor.prepareData(); actor.render(); }
    }
  });
  game.settings.register(SYSTEM_ID, "rerollOnes", {
    name: "ALIENSUN.Settings.rerollOnes", hint: "ALIENSUN.Settings.rerollOnesHint",
    scope: "world", config: true, type: Boolean, default: true
  });
  // Currencies: the value of each in Coalition Credits, and any the GM adds. Edited in its own window.
  game.settings.register(SYSTEM_ID, "currencies", {
    scope: "world", config: false, type: Object, default: {rates: {}, extra: []},
    onChange: () => { for ( const actor of game.actors ) actor.render(); }
  });
  game.settings.registerMenu(SYSTEM_ID, "currencyMenu", {
    name: "ALIENSUN.Currency.Title", label: "ALIENSUN.Currency.Title", hint: "ALIENSUN.Currency.MenuHint",
    icon: "fa-solid fa-coins", type: CurrencySettings, restricted: true
  });
  for ( const [key, initial] of [["burstHits", DEFAULT_BURST_HITS], ["autoHits", DEFAULT_AUTO_HITS]] ) {
    game.settings.register(SYSTEM_ID, key, {
      name: `ALIENSUN.Settings.${key}`, hint: `ALIENSUN.Settings.${key}Hint`,
      scope: "world", config: true, type: Number, default: initial
    });
  }
}

/** Rounds of a Burst or Full-Auto attack that can hit, before the result's multiplier. */
export function automaticHits() {
  const read = (key, fallback) => { try { return game.settings.get(SYSTEM_ID, key) || fallback; } catch { return fallback; } };
  return {burst: read("burstHits", DEFAULT_BURST_HITS), auto: read("autoHits", DEFAULT_AUTO_HITS)};
}

/** How Build is worked out. Falls back to the default while settings are not yet loaded. */
export function buildFormula() {
  try { return game.settings.get(SYSTEM_ID, "buildFormula"); }
  catch { return DEFAULT_BUILD_FORMULA; }
}

/** Whether a die that shows 1 is rolled again when attributes are rolled. */
export function rerollOnes() {
  try { return game.settings.get(SYSTEM_ID, "rerollOnes"); } catch { return true; }
}
