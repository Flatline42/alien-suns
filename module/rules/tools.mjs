/**
 * Tools and other gear used on a skill roll: what it adds to the roll, what using it costs, and what a bad result
 * does to it. Pure functions, no Foundry globals. Compared with the web companion app in tests/toolrolls.oracle.test.mjs.
 */
import {itemModifier, wearCondition} from "./gear.mjs";
import {attackMishap} from "./combat.mjs";

/** Gear that can be used on a roll: not a weapon or armor, and not put away. */
export const isUsableTool = item => item.type === "gear" && !item.system.stored;

/**
 * Whether a tool can be used now.
 * @param {{uses: {value: number, max: number}}} tool
 * @returns {"noUses"|null}  A key for the error, or null when it can be used.
 */
export function toolError(tool) {
  return tool.uses.max > 0 && tool.uses.value < 1 ? "noUses" : null;
}

/**
 * What using the tool once does to what is left of it. A tool with Uses loses one Use; anything else is used up
 * one at a time from the stack, down to none.
 * @returns {{uses?: number, quantity?: number, left: number, of: number|null, spent: boolean}}
 *   `left` is what remains, `of` the most Uses it has (null for a stack), `spent` whether nothing is left.
 */
export function useTool(tool) {
  if ( tool.uses.max > 0 ) {
    const uses = Math.max(0, tool.uses.value - 1);
    return {uses, left: uses, of: tool.uses.max, spent: uses === 0};
  }
  const quantity = Math.max(0, tool.quantity - 1);
  return {quantity, left: quantity, of: null, spent: quantity === 0};
}

/** The modifier the tool's Quality and Condition give to the roll. */
export const toolModifier = tool => itemModifier(tool.quality, tool.condition);

/**
 * What a roll made with a tool does to it. A failed roll wears the tool and may make it jam, using the same table
 * as a weapon's bad miss; the stress is the one for that result (the attack figure), not the ordinary skill one.
 * A success does nothing to it.
 * @param {object} result  The roll's result, as from resolveRoll.
 * @param {string} condition  The tool's Condition key.
 * @returns {{mishap: object|null, condition: string, stress: number|null}}
 */
export function toolOutcome(result, condition) {
  if ( result.success ) return {mishap: null, condition, stress: null};
  const mishap = attackMishap(result.attack, "tool");
  return {mishap, condition: wearCondition(condition, mishap.levels), stress: result.attack.stress};
}
