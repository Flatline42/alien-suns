/**
 * The Shopping tab of the character sheet: what the view shows (`shopView`) and what buying does (`purchase`).
 *
 * The rules are in rules/shop.mjs (a port of the app's shop). Prices there are in credits. Here the player picks the
 * currency to pay in; the price is shown in that currency at the world's rates, and the money comes out of that
 * currency's balance only. Nothing is exchanged for the player: with too little of a currency, they have to exchange
 * money first, with the fee. A GM (or Assistant GM) can switch on "give free" to hand gear out without charge.
 */
import {APP_CONDITIONS, APP_QUALITIES, CONDITIONS, QUALITIES} from "../config/rules.mjs";
import {currencies} from "../config/currency-settings.mjs";
import {gearItemData, loadGear} from "../data/library.mjs";
import {categoryOf} from "../rules/catalogue.mjs";
import {balance, convert, money} from "../rules/ledger.mjs";
import {createFashion} from "../rules/fashion.mjs";
import {QUALITY, SHOP_CATEGORIES, TAB_NAMES, facts, isWearable, list, notes, price} from "../rules/shop.mjs";

const t = key => game.i18n.localize(key);
const f = (key, data) => game.i18n.format(key, data);

/** The categories with a second filter, for the long lists that split into kinds (pistols and rifles, blades and batons, Armor Classes). */
const FILTERED = ["Firearms", "Melee Weapons", "Clothing & Accessories", "Armor", "Frames & Mechs"];

/** The kind of a line within its category, from the catalogue's groups (see rules/catalogue.mjs). */
const kindOf = entry => categoryOf(entry.t === "item" ? "gear" : entry.t, entry.x);

/** Groups of the lists that are sorted into headings: by Class for guns and armor, by what you own for ammunition. */
const BY_CLASS = ["Firearms", "Armor", "Frames & Mechs"];

const die = sides => Math.floor(CONFIG.Dice.randomUniform() * sides) + 1;

/** Whether this user may hand gear out for free: a GM or an Assistant GM. */
export const mayGiveFree = () => game.user.role >= CONST.USER_ROLES.ASSISTANT;

/** What the tab remembers while the sheet is open: the category, the currency and what is typed in each line. */
export class ShopState {
  category = SHOP_CATEGORIES[0];
  /** The kind chosen within the category, or "" for all of it. */
  kind = "";
  /** What is typed in the search box. It narrows the lines of the category shown. */
  search = "";
  /** The lines whose details are open, by name. */
  open = new Set();
  currency = "cr";
  free = false;
  rows = {};

  /** The line for an entry, made the first time it is seen: Standard, New, one, and a colour for what is worn. */
  row(entry, colourFor) {
    return this.rows[entry.x.n] ??= {
      q: "Standard", c: "New", qty: entry.t === "ammo" ? entry.x.size : 1, roll: "", col: isWearable(entry) ? colourFor(entry.x.n) : ""
    };
  }
}

/** The character in the shape the shop reads: the guns they own, so their ammunition is listed first. */
const owned = actor => ({
  items: actor.items.filter(i => i.type === "weapon" && i.system.kind === "gun").map(i => ({w: {k: "gun", ammo: [...i.system.ammunition]}, name: i.name}))
});

/** A colour for a garment, from the character's background (their ethnicity), as the app does. */
const colourFor = actor => name => createFashion(die).color(name, actor.system.bio.ethnicity);

/**
 * What it costs to buy this line, in the currency chosen.
 * @returns {{credits: number|null, amount: number, short: boolean, noValue: boolean}}
 */
function quote(entry, row, state, currencyList, book) {
  const credits = price(entry, row);
  if ( credits === null ) return {credits: null, amount: 0, short: false, noValue: false};
  if ( state.free ) return {credits, amount: 0, short: false, noValue: false};
  const amount = convert(currencyList, credits, "cr", state.currency);
  return {credits, amount, short: amount > balance(book, state.currency), noValue: amount <= 0};
}

/** The data the Shopping tab's template shows. */
export async function shopView(actor, state) {
  const catalogue = await loadGear(), currencyList = currencies(), book = actor.system.money;
  const make = colourFor(actor);
  const plain = ["Ammunition", "Refills"].includes(state.category);
  const all = list(catalogue, state.category, owned(actor));
  const kinds = FILTERED.includes(state.category) ? [...new Set(all.map(kindOf))] : [];
  const kind = kinds.includes(state.kind) ? state.kind : "";
  const entries = kind ? all.filter(e => kindOf(e) === kind) : all;
  const free = state.free && mayGiveFree();
  const paying = {...state, free};

  const lines = entries.map(entry => {
    const x = entry.x, row = state.row(entry, make), count = Math.max(1, Math.floor(+row.qty) || 1);
    const cost = quote(entry, row, paying, currencyList, book);
    const dieSize = !plain && ["Kludged", "Ad-Hoc"].includes(row.q) ? QUALITY[row.q][0] : 0;
    const each = count > 1 && cost.credits !== null ? convert(currencyList, price(entry, {...row, qty: 1}), "cr", state.currency) : 0;
    return {
      name: x.n, open: state.open.has(x.n), searchText: `${x.n} ${x.d ?? ""} ${x.mech ?? ""}`.toLowerCase(), plain, qty: row.qty, description: x.d ?? "", mechanics: x.mech ?? "", facts: facts(entry),
      qualities: APP_QUALITIES.filter(q => q in QUALITY).map(q => ({value: q, selected: q === row.q, label: q === "Standard" ? t("ALIENSUN.Shop.StandardMPAD") : q})),
      conditions: APP_CONDITIONS.map(c => ({value: c, selected: c === row.c, label: t(`ALIENSUN.Condition.${CONDITIONS[APP_CONDITIONS.indexOf(c)].key}`)})),
      notes: plain ? null : notes(entry, row.q, row.c), wearable: isWearable(entry), colour: row.col,
      die: dieSize, roll: row.roll, listPrice: x.price,
      needsRoll: cost.credits === null, priceLabel: cost.credits === null ? f("ALIENSUN.Shop.RollDie", {die: dieSize}) : free ? t("ALIENSUN.Shop.Free") : money(currencyList, cost.amount, state.currency),
      eachLabel: each && !free ? f("ALIENSUN.Shop.Each", {price: money(currencyList, each, state.currency)}) : "",
      short: cost.short, noValue: cost.noValue, canBuy: cost.credits !== null && !cost.short && !cost.noValue,
      group: BY_CLASS.includes(state.category) ? f("ALIENSUN.Shop.Class", {class: x.cl}) : plain ? t(x.mine ? "ALIENSUN.Shop.ForWhatYouOwn" : "ALIENSUN.Shop.EverythingElse") : ""
    };
  });

  const groups = [];
  for ( const line of lines ) {
    let group = groups.find(g => g.title === line.group);
    if ( !group ) groups.push(group = {title: line.group, lines: []});
    group.lines.push(line);
  }
  return {
    categories: SHOP_CATEGORIES.map(c => ({key: c, label: TAB_NAMES[c] ?? c, active: c === state.category})),
    category: state.category, search: state.search, plain, groups, empty: !lines.length,
    kinds: kinds.length > 1 ? [{key: "", label: t("ALIENSUN.Shop.AllKinds"), count: all.length, active: !kind},
      ...kinds.map(k => ({key: k, label: t(`ALIENSUN.Gear.Category.${k}`), count: all.filter(e => kindOf(e) === k).length, active: k === kind}))] : [],
    currencies: currencyList.map(c => ({key: c.key, label: `${c.name} (${c.symbol})`, selected: c.key === state.currency})),
    balance: money(currencyList, balance(book, state.currency), state.currency),
    mayGiveFree: mayGiveFree(), free
  };
}

/** The item type a shop entry makes. */
const ITEM_TYPE = {weapon: "weapon", armor: "armor", item: "gear"};

/**
 * Buy a line of the list: take the money out of the chosen currency (unless it is free), then put the gear on the
 * character: ammunition into the reserve, anything else as a new item.
 * @returns {Promise<string|null>}  What was bought, or null if it could not be (a notice says why).
 */
export async function purchase(actor, state, name) {
  const catalogue = await loadGear(), currencyList = currencies(), book = actor.system.money;
  const entry = list(catalogue, state.category, owned(actor)).find(e => e.x.n === name);
  if ( !entry ) return null;
  const row = state.row(entry, colourFor(actor));
  const free = state.free && mayGiveFree();
  const cost = quote(entry, row, {...state, free}, currencyList, book);
  if ( cost.credits === null ) return null;
  if ( cost.noValue ) {
    ui.notifications.warn(f("ALIENSUN.Shop.NoValue", {currency: state.currency}));
    return null;
  }
  if ( cost.short ) {
    ui.notifications.warn(f("ALIENSUN.Shop.NotEnough", {
      price: money(currencyList, cost.amount, state.currency), balance: money(currencyList, balance(book, state.currency), state.currency)
    }));
    return null;
  }

  const count = Math.max(1, Math.floor(+row.qty) || 1);
  let what;
  if ( entry.t === "ammo" ) {
    await actor.setAmmoReserve(entry.x.a, actor.ammoReserve(entry.x.a) + count);
    what = `${count} ${entry.x.n}`;
  } else {
    const data = await gearItemData(ITEM_TYPE[entry.t], entry.x, {
      quality: QUALITIES[APP_QUALITIES.indexOf(row.q)].key, condition: CONDITIONS[APP_CONDITIONS.indexOf(row.c)].key, quantity: count
    });
    data.system.price = Math.round(price(entry, {...row, qty: 1}));
    if ( row.col?.trim() ) data.system.colour = row.col.trim().slice(0, 60);
    await actor.createEmbeddedDocuments("Item", [data]);
    what = `${count > 1 ? `${count} x ` : ""}${data.name} (${t(`ALIENSUN.Quality.${data.system.quality}`)}, ${t(`ALIENSUN.Condition.${data.system.condition}`)})`;
  }
  if ( !free ) {
    await actor.addLedgerEntry({what, cat: entry.t === "ammo" ? "Ammunition" : "Gear", dir: "out", amount: cost.amount, cur: state.currency});
  }
  row.roll = "";
  row.qty = entry.t === "ammo" ? entry.x.size : 1;
  ui.notifications.info(free ? f("ALIENSUN.Shop.Given", {what}) : f("ALIENSUN.Shop.Bought", {what, price: money(currencyList, cost.amount, state.currency)}));
  return what;
}

/** A new colour or pattern for a garment in the list, as the app's "Another" button. */
export function newColour(actor, state, name) {
  const row = state.rows[name];
  if ( row ) row.col = colourFor(actor)(name);
}

/** Change one thing typed on a line (`qty`, `q`, `c`, `roll` or `col`). A new Quality brings the Condition it is usually sold in. */
export function setRow(state, name, field, value) {
  const row = state.rows[name];
  if ( !row ) return;
  row[field] = value;
  if ( field === "q" ) {
    row.c = QUALITY[value]?.[1] ?? row.c;
    row.roll = "";
  }
}
