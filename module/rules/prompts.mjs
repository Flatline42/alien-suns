/**
 * What the player is shown for a roll: the table it is read against, with each row's text. Helpers for the rules, which
 * hand the label and table to `d(sides, label, {table})` so the wizard can show them. The tests' plain `d` ignores both.
 */
import {rollTogether} from "./tape.mjs";

export {rollTogether};

/** The short text of a life-table row for showing in a prompt: its first two cells with some words in them. */
const words = cells => cells.filter((x, i) => i < 2 && x && /[a-z]{3}/i.test(x)).map(x => String(x).split("\n").join(" ").replace(/\.$/, "")).join(". ");

/** A prompt table from rows `{lo, hi, c}` (as origins.mjs reads life tables). */
export const tableOfRows = rows => rows.map(r => [r.lo, r.hi, words(r.c)]);

/** A prompt table from a plain list: one row for each of the first `list.length` numbers. */
export const tableOfList = list => list.map((x, i) => [i + 1, i + 1, typeof x === "string" ? x : x?.name ?? x?.n ?? String(x)]);

/** A prompt table from rows `{lo, hi, name}` (deployments, satisfaction rows). */
export const tableOfNamed = rows => rows.map(r => [r.lo, Math.min(r.hi, 99), r.name]);
