/**
 * What stress does: Breaks, psychological Conditions, Addictions and Composure saves.
 * Pure functions with no Foundry globals. Every die comes from `d(sides)`, a function that returns 1 to `sides`, so
 * the dice can be Foundry's or a test's. Compared with the web companion app in tests/stress.oracle.test.mjs.
 *
 * The tables are the lists in data/reference/ (breaks, catas, conditions, addictions): rows of `{lo, hi, c: [...]}`.
 */

/** The row of a table that a roll falls in. */
export const tableRow = (table, roll) => table.find(row => roll >= row.lo && roll <= row.hi);

/** The sum of `n` dice with `sides` sides. */
export function rollSum(d, n, sides) {
  let total = 0;
  for ( let i = 0; i < n; i++ ) total += d(sides);
  return total;
}

/** Roll an amount written as "0", "5" or "2D10". */
export function rollAmount(text, d) {
  const dice = /^\s*(\d+)\s*d\s*(\d+)\s*$/i.exec(String(text));
  return dice ? rollSum(d, Number(dice[1]), Number(dice[2])) : Number(/\d+/.exec(String(text))?.[0] ?? 0);
}

/** Lower-case words only, so "Violence: Combat" and "violence - combat" are alike. */
const normal = text => String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** The highest Addiction level ("CAT-5" is 5). */
const addictionCap = text => Number(/(\d)/.exec(text)?.[1] ?? 5);

/**
 * The state the Break rules read and change. `conditions` are `{name, form, effect}` (form "Minor" or "Serious"),
 * `addictions` are `{name, cat, cap, potency, withdrawal, cost}`. `empathy` and `conviction` are the base values.
 * @typedef {{conditions: object[], addictions: object[], empathy: number, conviction: number}} MindState
 */

const copyState = state => ({
  conditions: state.conditions.map(c => ({...c})), addictions: state.addictions.map(a => ({...a})),
  empathy: state.empathy, conviction: state.conviction
});

/** Roll a new Addiction, or push an existing one up a level (to its cap). Changes `state`; returns the event. */
function rollAddiction(state, level, tables, d) {
  const roll = d(10);
  const [name, , potency, catText, withdrawal, cost] = tableRow(tables.addictions, roll).c;
  const cap = addictionCap(catText);
  const had = state.addictions.find(a => a.name === name);
  if ( had ) {
    had.cat = Math.min(cap, had.cat + 1);
    return {type: "addiction", status: "rises", name, cat: had.cat, cap, roll};
  }
  const cat = Math.min(level, cap);
  const addiction = {name, cat, cap, potency, withdrawal, cost};
  state.addictions.push(addiction);
  return {type: "addiction", status: "new", name, cat, cap, roll, addiction};
}

/**
 * Roll a psychological Condition. "It Passes" gives nothing in the Minor form, and a Minor Condition in the Serious
 * form. A Condition already held that is Minor becomes Serious.
 * Changes `state`.
 * @param {"Minor"|"Serious"} form
 * @returns {object[]}  Events: `{type: "condition", name, form, status: "new"|"worse"|"same"|"passes", roll}` and
 *   what the Condition brings with it (an Addiction, lost Empathy or Conviction).
 */
export function rollCondition(state, form, tables, d) {
  const roll = d(10);
  const [name, minor, serious] = tableRow(tables.conditions, roll).c;
  const minorForm = form === "Minor";
  if ( roll === 10 ) return minorForm ? [{type: "condition", status: "passes", name, form, roll}] : rollCondition(state, "Minor", tables, d);

  const had = state.conditions.find(c => c.name === name);
  if ( had ) {
    const worse = had.form === "Minor";
    if ( worse ) Object.assign(had, {form: "Serious", effect: serious});
    return [{type: "condition", status: worse ? "worse" : "same", name, form: had.form, effect: had.effect, roll}];
  }
  const events = [{type: "condition", status: "new", name, form, effect: minorForm ? minor : serious, roll}];
  state.conditions.push({name, form, effect: minorForm ? minor : serious});
  if ( name === "Dependence" ) events.push(rollAddiction(state, minorForm ? 2 : 3, tables, d));
  if ( name === "Emotional Numbing" ) {
    const lost = rollSum(d, minorForm ? 1 : 2, 10), from = state.empathy;
    state.empathy = Math.max(1, from - lost);
    events.push({type: "numbing", lost, from, to: state.empathy});
  }
  if ( name === "Depressive Episode" ) {
    const from = state.conviction;
    state.conviction = Math.max(1, from - (minorForm ? 5 : 10));
    events.push({type: "depression", from, to: state.conviction, lost: minorForm ? 5 : 10});
  }
  return events;
}

/**
 * Make the changes a Break's events describe on a state. Used when the player presses Apply, which can be later than
 * the roll: it changes what is there now rather than putting back what was there then.
 * @returns {MindState} A new state.
 */
export function applyEvents(state, events) {
  const next = copyState(state);
  for ( const e of events ) {
    if ( e.type === "condition" && e.status === "new" ) next.conditions.push({name: e.name, form: e.form, effect: e.effect});
    else if ( e.type === "condition" && e.status === "worse" ) Object.assign(next.conditions.find(c => c.name === e.name) ?? {}, {form: e.form, effect: e.effect});
    else if ( e.type === "addiction" && e.status === "new" ) next.addictions.push({...e.addiction});
    else if ( e.type === "addiction" && e.status === "rises" ) {
      const had = next.addictions.find(a => a.name === e.name);
      if ( had ) had.cat = Math.min(e.cap, had.cat + 1);
    }
    else if ( e.type === "numbing" ) next.empathy = Math.max(1, next.empathy - e.lost);
    else if ( e.type === "depression" ) next.conviction = Math.max(1, next.conviction - e.lost);
  }
  return next;
}

/** Whether a Condition the character has doubles the time Break Reactions last. */
export const doublesReactions = conditions => conditions.some(c => /Break Reactions last twice as long/.test(c.effect ?? ""));

/**
 * What a Break brings. One broken die is a Break Reaction; two add a Minor Condition, three a Serious one; four or
 * more are a Catastrophic Response and a Serious Condition. Reaching 100 Stress ("breakingPoint") is a Serious
 * Condition on its own.
 * @param {number|"breakingPoint"} count  Broken dice.
 * @param {MindState} state
 * @returns {{events: object[], state: MindState, stressGain: number}}
 *   `stressGain` is the Stress a Hold brings (the character keeps it together and pays for it).
 */
export function breakOutcome(count, state, tables, d) {
  const next = copyState(state);
  const events = [];
  let stressGain = 0;
  if ( count === "breakingPoint" ) {
    events.push({type: "breakingPoint"}, ...rollCondition(next, "Serious", tables, d));
  } else if ( count >= 4 ) {
    const roll = d(10);
    const [name, text] = tableRow(tables.catas, roll).c;
    // "for 1D10 minutes" becomes the number rolled.
    const filled = text.replace(/1D(\d+) (minutes|hours|rounds)/, (m, sides, unit) => `${d(Number(sides))} ${unit}`);
    events.push({type: "catastrophic", roll, name, text: filled}, ...rollCondition(next, "Serious", tables, d));
  } else {
    if ( count > 1 ) events.push(...rollCondition(next, count === 2 ? "Minor" : "Serious", tables, d));
    const doubled = doublesReactions(next.conditions);
    const roll = d(10);
    const [name, text] = tableRow(tables.breaks, roll).c;
    const event = {type: "reaction", roll, name, text: text.replace(/\s*\+1D4 Stress\.?/, "")};
    if ( roll === 10 ) {
      stressGain = d(4);
      event.stress = stressGain;
    } else {
      event.rounds = d(4) * (doubled ? 2 : 1);
      event.doubled = doubled;
    }
    events.push(event);
  }
  return {events, state: next, stressGain};
}

/** Whether a trigger is one the character is hardened to: its whole group ("Violence") or that trigger ("Violence: Combat"). */
export function isHardened(hardened, trigger) {
  return hardened.some(entry => {
    const [group, name] = String(entry).split(/:\s*/);
    return normal(entry) === normal(trigger.g) || normal(group) === normal(trigger.g) && normal(name) === normal(trigger.n);
  });
}

/** The name a trigger's saves are counted under. */
export const triggerKey = trigger => `${trigger.g}: ${trigger.n}`;

/** A character who has saved against a trigger this many times has built up a tolerance for it. */
export const SAVES_FOR_TOLERANCE = 3;

/**
 * What a Composure save costs. A character who is hardened to the trigger, or has saved against it three times,
 * always takes the lowest amount. A save that is passed (and not already at the lowest amount) counts toward three.
 * @param {{g: string, n: string, ok: string, fail: string}} trigger  A row of the stressors list.
 * @param {object} p
 * @param {boolean} p.success
 * @param {string[]} p.hardened
 * @param {number} p.saved   Times this trigger has been saved against.
 * @returns {{amount: string, stress: number, hardened: boolean, tolerant: boolean, countSave: boolean}}
 */
export function composureCost(trigger, {success, hardened, saved}, d) {
  const isHard = isHardened(hardened, trigger);
  const tolerant = !isHard && saved >= SAVES_FOR_TOLERANCE;
  const lowest = isHard || tolerant;
  const amount = success || lowest ? trigger.ok : trigger.fail;
  return {amount, stress: rollAmount(amount, d), hardened: isHard, tolerant, countSave: success && !lowest};
}
