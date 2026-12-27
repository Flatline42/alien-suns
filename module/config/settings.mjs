import {BUILD_FORMULAS, DEFAULT_BUILD_FORMULA} from "./rules.mjs";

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
}

/** How Build is worked out. Falls back to the default while settings are not yet loaded. */
export function buildFormula() {
  try { return game.settings.get(SYSTEM_ID, "buildFormula"); }
  catch { return DEFAULT_BUILD_FORMULA; }
}
