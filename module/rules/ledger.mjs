/**
 * Money: seven currencies, a list of income and expenses, and the balances they lead to.
 *
 * A port of the app's `Ledger`, with no Foundry globals, so it can be tested in Node (tests/ledger.oracle.test.mjs
 * runs it side by side with the app). A "book" is `{balances: {cr: 5675, sol: 20}, entries: [...]}`; the functions
 * that change money change the book they are given, and the sheet saves the result. The newest entry is first.
 *
 * Every entry moves a balance: adding one adds or takes the money, removing one gives it back. So the list always
 * adds up, and a balance typed in by hand is kept as a "Correction" entry for the same reason.
 */

/** Key, name, symbol, value of one unit in Coalition Credits, and whether the symbol goes before the number. */
const BASE = [
  ["cr", "Coalition Credit", "cr", 1], ["sol", "Terran Sols", "$", 2, true], ["nacre", "Salbao Nacre", "\u03a9", 0.75],
  ["chit", "Sanders Chits", "\u20a1", 0.75, true], ["shaqfa", "Greater Azure Shaqfa", "\u0646", 0.95],
  ["siqil", "Great Sah'ran Siqil", "\u015f", 0.45], ["marq", "Port Haven Marq", "mk", 0.5]
];

/** The seven currencies the game starts with. Credits are the unit the others are measured in. */
export const DEFAULT_CURRENCIES = BASE.map(([key, name, symbol, rate, before]) => ({key, name, symbol, rate, before: !!before}));

export const INCOME = ["Pay", "Contract", "Sale", "Loan", "Gift", "Other income"];
export const EXPENSES = [
  "Food and lodging", "Rent", "Gear", "Ammunition", "Fuel and docking", "Travel", "Medical", "Repairs", "Debt payment",
  "Fines and fees", "Bribes", "Other expense"
];
/** Two categories the sheet writes itself. They are left out of the income and expense totals. */
export const EXCHANGE = "Exchange";
export const CORRECTION = "Correction";

export const round2 = n => Math.round((Number(n) || 0) * 100) / 100;

/**
 * The currencies in play: the seven defaults with the GM's rates, then any the GM added.
 * @param {Object<string, number>} [rates]  New values for default currencies, by key. Zero or less is ignored.
 * @param {object[]} [extra]                Currencies the GM added: {key, name, symbol, rate, before}.
 */
export function currencyList(rates = {}, extra = []) {
  const list = DEFAULT_CURRENCIES.map(c => ({...c, rate: Number(rates[c.key]) > 0 ? Number(rates[c.key]) : c.rate}));
  return list.concat(extra.map(c => ({before: false, ...c, rate: Number(c.rate) || 0})));
}

/** One currency by key. A currency the GM later removed still has to be shown, so it is a stand-in with no value. */
export function currency(list, key) {
  return list.find(c => c.key === key) ?? {key, name: "Removed currency", symbol: "?", rate: 0, before: false};
}

/** An amount with its symbol: "$12.50", "5,675.00cr". Negative amounts get a real minus sign. */
export function money(list, amount, key) {
  const c = currency(list, key);
  const digits = Math.abs(round2(amount)).toLocaleString("en-US", {minimumFractionDigits: 2, maximumFractionDigits: 2});
  return (amount < 0 ? "\u2212" : "") + (c.before ? c.symbol + digits : digits + c.symbol);
}

export const balance = (book, key) => Number(book.balances?.[key]) || 0;
const setBalance = (book, key, value) => { (book.balances ??= {})[key] = round2(value); };

/** What an entry does to its balance: money in is positive, money out is negative. */
export const signed = entry => (entry.dir === "out" ? -1 : 1) * (Number(entry.amount) || 0);
const move = (book, entry, way) => setBalance(book, entry.cur, balance(book, entry.cur) + way * signed(entry));

let counter = 0;
const newId = () => `l${Date.now().toString(36)}${(counter++).toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

/**
 * Add an entry (`{date, what, cat, dir: "in" | "out", amount, cur}`) and move the money. Returns the entry.
 * The id and the date are made up if they are not given.
 */
export function addEntry(book, entry, {date = "", id = newId} = {}) {
  const made = {id: id(), date, what: "", cat: "", dir: "out", cur: "cr", ...entry, amount: Math.abs(round2(entry.amount))};
  (book.entries ??= []).unshift(made);
  move(book, made, 1);
  return made;
}

/** Remove the entry at an index, and give the money back. */
export function removeEntry(book, index) {
  const [entry] = book.entries.splice(index, 1);
  if ( entry ) move(book, entry, -1);
  return entry;
}

/** Change one field of an entry and move the money to match. */
export function editEntry(book, index, field, value) {
  const entry = book.entries[index];
  if ( !entry ) return;
  move(book, entry, -1);
  entry[field] = field === "amount" ? Math.abs(round2(value)) : value;
  move(book, entry, 1);
}

/** A balance typed in by hand is kept as a correction, so that the list still adds up. */
export function correctBalance(book, key, value, options) {
  const difference = round2(value - balance(book, key));
  if ( difference ) addEntry(book, {what: "Balance changed by hand", cat: CORRECTION, dir: difference > 0 ? "in" : "out", amount: difference, cur: key}, options);
}

/**
 * What an amount of one currency buys of another. Nothing if the other has no value.
 * @param {number} [fee]  A percentage (0-100) of what is received that the exchange keeps back.
 */
export function convert(list, amount, from, to, fee = 0) {
  const kept = 1 - Math.min(100, Math.max(0, Number(fee) || 0)) / 100;
  return currency(list, to).rate > 0 ? round2(amount * currency(list, from).rate / currency(list, to).rate * kept) : 0;
}

/**
 * Change money from one currency to another: an expense in the first and an income in the second. Returns what was
 * bought.
 * @param {number} [fee]  The exchange fee in percent, kept back from what is received and named in the entries.
 */
export function exchange(book, list, amount, from, to, options, fee = 0) {
  const got = convert(list, amount, from, to, fee);
  if ( !(amount > 0) || from === to || !got ) return 0;
  const what = `${money(list, amount, from)} for ${money(list, got, to)}${Number(fee) ? `, ${Number(fee)}% fee` : ""}`;
  addEntry(book, {what, cat: EXCHANGE, dir: "out", amount, cur: from}, options);
  addEntry(book, {what, cat: EXCHANGE, dir: "in", amount: got, cur: to}, options);
  return got;
}

/** Money held before the first entry: the balance less everything the entries have added. */
export function opening(book, key) {
  return round2(balance(book, key) - (book.entries ?? []).filter(e => e.cur === key).reduce((t, e) => t + signed(e), 0));
}

/** Everything held, in credits. */
export function worth(book, list) {
  return round2(list.reduce((t, c) => t + balance(book, c.key) * c.rate, 0));
}

/** Total income or total expenses in credits. Exchanges and corrections are not income or expense. */
export function total(book, list, dir) {
  return round2((book.entries ?? []).filter(e => e.dir === dir && e.cat !== EXCHANGE && e.cat !== CORRECTION)
    .reduce((t, e) => t + e.amount * currency(list, e.cur).rate, 0));
}
