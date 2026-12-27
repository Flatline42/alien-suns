/**
 * Rolling amounts as the pages write them: "2D10", "1D6+2", "3", "1D10x100". No Foundry globals; the die is handed in.
 */
import {normalize} from "./skill-names.mjs";
import {rollTogether} from "./tape.mjs";

/**
 * Roll an amount written the way the pages write it: "2D10", "1D6+2", "3", "1D10x100".
 * @param {string} [label]  What the dice are for, shown to the player when they roll them.
 * @returns {number}
 */
export function rollText(text, d, label = "") {
  const clean = normalize(String(text)).replace(/,/g, "");
  const m = /^([+-]?)\s*(?:(\d+)\s*[dD]\s*(\d+))?\s*(?:([+-]?)\s*(\d+))?\s*(?:x\s*(\d+))?/.exec(clean);
  if ( !m ) return 0;
  let value = 0;
  if ( m[2] ) {
    const sides = Number(m[3]), shown = label ? `${label}: ${Number(m[2])}D${sides}` : `${Number(m[2])}D${sides}`;
    value += rollTogether(d, Array.from({length: Number(m[2])}, () => ({sides, label: shown})), label).reduce((a, b) => a + b, 0);
  }
  if ( m[5] ) value += (m[4] === "-" ? -1 : 1) * Number(m[5]);
  if ( m[6] ) value *= Number(m[6]);
  return (m[1] === "-" ? -1 : 1) * value;
}

const NUMBER_WORDS = {a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, "at least 1": 1, "at least 2": 2};

/** "one", "two", "1D4", "3": how many. */
export function countOf(word, d) {
  const w = (word || "one").toLowerCase().trim();
  return NUMBER_WORDS[w] || (/d/.test(w) ? rollText(w, d) : parseInt(w.replace(/\D/g, "")) || 1);
}
