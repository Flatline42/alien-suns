/**
 * Rolling one die at a time, with the player in the loop. The rules are plain synchronous functions that call
 * `d(sides, label, info)` for every die, but Foundry rolls dice asynchronously (and with physical dice switched on, waits
 * for a person to type the number). A tape joins the two, as the web companion app's does:
 *
 * - `tape.rolls` holds every die rolled so far, in order.
 * - `run(tape, script)` starts the script from its beginning with those dice. When the script asks for a die the tape does
 *   not have yet, the run stops and says which one it needs (`{need}`); the caller gets the number however it likes, pushes
 *   it onto the tape and runs again. A script that finishes returns `{done: true, value}`.
 * - Scripts must be repeatable: the same tape always gives the same result (they build the character from scratch each run).
 *
 * Dice that belong together (three Bond dice, the two Aging checks, "2D10") are asked for as a group with `d.together(items)`;
 * the player is prompted for all of them at once, as in the app. A plain `d` has no `together`; `rollTogether` below covers both.
 *
 * `label` says what the roll is for; `info` is `{table: [[lo, hi, text]...], mod, check}` for showing the table the roll is read
 * against. Both are ignored by the rules' tests, which use a plain `d`.
 */

/** A new, empty tape. */
export const createTape = () => ({rolls: []});

/** Thrown inside a run when the tape has no die for the roll being asked for. */
class NeedRoll extends Error {
  constructor(request) {
    super("a die is needed");
    this.request = request;
  }
}

/**
 * Run a script against a tape.
 * @param {{rolls: object[]}} tape
 * @param {function(function): *} script  Called with `d(sides, label, info)`.
 * @param {object} [o]
 * @param {function(number): number} [o.fill]  Rolls any die the tape lacks (and puts it on the tape, marked `auto`) instead of stopping.
 * @param {function(number): number} [o.auto]  Rolls the dice the app never asks about (names, which random career) when `info.auto` is set; they go on the tape too.
 * @param {number} [o.stopAfter]  Stop (as if a die were needed) once this many dice are used: to show the state just before a later roll.
 * @returns {{done: true, value: *, used: number}|{need: {sides: number, label: string, info: object, index: number}|{group: object[], index: number}, used: number}}
 */
export function run(tape, script, {fill = null, auto = null, stopAfter = Infinity} = {}) {
  let used = 0;
  const d = (sides, label = "", info = {}) => {
    const index = used;
    if ( index >= stopAfter ) throw new NeedRoll({sides, label, info, index});
    let roll = tape.rolls[index];
    if ( roll && roll.sides !== sides ) {
      // The script now asks for something else here (the player went back and chose differently): the rest is stale.
      tape.rolls.length = index;
      roll = undefined;
    }
    if ( !roll ) {
      const maker = info.auto && auto ? auto : fill;
      if ( !maker ) throw new NeedRoll({sides, label, info, index});
      roll = {sides, value: maker(sides), auto: true};
      tape.rolls.push(roll);
    }
    used++;
    return roll.value;
  };
  d.together = items => {
    const start = used;
    if ( start >= stopAfter ) throw new NeedRoll({group: items, index: start});
    const have = items.every((item, i) => tape.rolls[start + i] && tape.rolls[start + i].sides === item.sides);
    if ( !have && !fill ) {
      // The player enters the whole group at once, so a part-entered group starts again.
      tape.rolls.length = Math.min(tape.rolls.length, start);
      throw new NeedRoll({group: items, index: start});
    }
    return items.map(item => d(item.sides, item.label, item.info));
  };
  try {
    return {done: true, value: script(d), used};
  } catch ( error ) {
    if ( error instanceof NeedRoll ) return {need: error.request, used};
    throw error;
  }
}

/** Put the number for the roll just asked for on the tape; a group takes one number for each die, in order. */
export function enter(tape, need, value) {
  tape.rolls.length = need.index;
  if ( need.group ) need.group.forEach((item, i) => tape.rolls.push({sides: item.sides, value: value[i], auto: false}));
  else tape.rolls.push({sides: need.sides, value, auto: false});
}

/** Take back the last die the player chose to roll (and any the program rolled after it). */
export function back(tape) {
  while ( tape.rolls.length && tape.rolls.at(-1).auto ) tape.rolls.pop();
  tape.rolls.pop();
}

/**
 * Roll dice that belong together: as a group when `d` supports it, one after another when it does not.
 * @param {string} [heading]  What the group is for ("Where you are from"), shown above its dice.
 */
export const rollTogether = (d, items, heading = "") => d.together
  ? d.together(heading ? items.map(item => ({...item, info: {...item.info, heading}})) : items)
  : items.map(item => d(item.sides));
