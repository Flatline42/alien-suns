/**
 * Differential tests for money: the same random run of income, expenses, exchanges, edits and hand-typed balances is
 * given to the web companion app's `Ledger` and to ours, and the balances, entries and totals have to match.
 * Skips itself when the app is not on this machine.
 */
import {test, describe} from "node:test";
import assert from "node:assert/strict";
import {appPath, loadApp} from "./oracle/load-app.mjs";
import {between, pick, rng} from "./oracle/fixtures.mjs";
import * as ledger from "../module/rules/ledger.mjs";

const plain = value => JSON.parse(JSON.stringify(value));
const app = appPath ? loadApp() : null;
const options = {skip: app ? false : "the web companion app is not on this machine"};
const KEYS = ledger.DEFAULT_CURRENCIES.map(c => c.key);

/** Our entries use `amount`; the app's use `amt`. Ids are made up on each side, so they are left out. */
const theirEntries = ch => plain(ch.ledger).map(({id, amt, ...rest}) => ({...rest, amount: amt}));
const ourEntries = book => plain(book.entries).map(({id, ...rest}) => rest);

/** Run one random history on both and compare after every step. */
function run(seed) {
  const rand = rng(seed);
  const rates = rand() < 0.5 ? {} : {sol: between(rand, 1, 40) / 10, marq: between(rand, 1, 20) / 10};
  const extra = rand() < 0.5 ? [] : [{k: "xtest", n: "Test coin", s: "T", r: between(rand, 1, 50) / 10, pre: true}];
  app.Ledger.setup(rates, extra);
  const list = ledger.currencyList(rates, extra.map(c => ({key: c.k, name: c.n, symbol: c.s, rate: c.r, before: c.pre})));
  const keys = [...KEYS, ...extra.map(c => c.k)];

  const start = between(rand, 0, 20000);
  const theirs = {cash: start, funds: {}, ledger: [], date: "Day 1"};
  const ours = {balances: {cr: start}, entries: []};
  const options = {date: "Day 1"};
  const check = step => {
    assert.deepEqual(theirEntries(theirs), ourEntries(ours), `entries after step ${step} (seed ${seed})`);
    for ( const k of keys ) {
      assert.equal(ledger.balance(ours, k), app.Ledger.bal(theirs, k), `${k} after step ${step} (seed ${seed})`);
      assert.equal(ledger.opening(ours, k), app.Ledger.opening(theirs, k), `opening ${k}`);
    }
    assert.equal(ledger.worth(ours, list), app.Ledger.worth(theirs));
    for ( const dir of ["in", "out"] ) assert.equal(ledger.total(ours, list, dir), app.Ledger.total(theirs, dir));
  };

  for ( let step = 0; step < 40; step++ ) {
    const kind = pick(rand, ["add", "add", "add", "remove", "edit", "correct", "exchange"]);
    const cur = pick(rand, keys), amount = between(rand, 1, 500000) / 100;
    if ( kind === "add" ) {
      const entry = {what: `thing ${step}`, cat: pick(rand, ledger.EXPENSES), dir: pick(rand, ["in", "out"]), amount, cur};
      app.Ledger.add(theirs, {...entry, amt: amount});
      ledger.addEntry(ours, entry, options);
    } else if ( kind === "remove" && theirs.ledger.length ) {
      const i = between(rand, 0, theirs.ledger.length - 1);
      app.Ledger.remove(theirs, i);
      ledger.removeEntry(ours, i);
    } else if ( kind === "edit" && theirs.ledger.length ) {
      const i = between(rand, 0, theirs.ledger.length - 1);
      const [field, value] = pick(rand, [["amount", amount], ["cur", cur], ["dir", pick(rand, ["in", "out"])], ["what", "renamed"]]);
      app.Ledger.edit(theirs, i, field === "amount" ? "amt" : field, value);
      ledger.editEntry(ours, i, field, value);
    } else if ( kind === "correct" ) {
      app.Ledger.correct(theirs, cur, amount);
      ledger.correctBalance(ours, cur, amount, options);
    } else if ( kind === "exchange" ) {
      const other = pick(rand, keys);
      const fee = between(rand, 0, 25);
      const got = app.Ledger.exchange(theirs, amount, cur, other, fee);
      assert.equal(ledger.exchange(ours, list, amount, cur, other, options, fee), got);
    }
    check(step);
  }
  // Display and conversion.
  for ( const k of keys ) for ( const n of [0, 1.5, -1234.567, 98765.4] ) {
    assert.equal(ledger.money(list, n, k), app.Ledger.money(n, k));
    assert.equal(ledger.convert(list, n, k, "sol"), app.Ledger.convert(n, k, "sol"));
  }
  assert.equal(ledger.money(list, 5, "gone"), app.Ledger.money(5, "gone"));
}

describe("money against the web companion app", options, () => {
  test("a run of entries, exchanges and corrections gives the same books", () => {
    for ( let seed = 1; seed <= 300; seed++ ) run(seed);
  });

  test("the app's own currency list and ours agree", () => {
    app.Ledger.setup({}, []);
    assert.deepEqual(
      plain(app.Ledger.list().map(c => [c.k, c.n, c.s, c.r, c.pre])),
      ledger.DEFAULT_CURRENCIES.map(c => [c.key, c.name, c.symbol, c.rate, c.before])
    );
    assert.deepEqual(plain(app.Ledger.IN), ledger.INCOME);
    assert.deepEqual(plain(app.Ledger.OUT), ledger.EXPENSES);
  });
});

describe("money, on its own", () => {
  const list = ledger.currencyList();
  test("an entry moves the balance and removing it gives it back", () => {
    const book = {balances: {cr: 100}, entries: []};
    ledger.addEntry(book, {what: "Rent", dir: "out", amount: 30.5, cur: "cr"});
    assert.equal(book.balances.cr, 69.5);
    ledger.removeEntry(book, 0);
    assert.equal(book.balances.cr, 100);
  });
  test("a rate of zero or less keeps the default; a currency with no value buys nothing", () => {
    assert.equal(ledger.currencyList({sol: 0}).find(c => c.key === "sol").rate, 2);
    assert.equal(ledger.convert(ledger.currencyList({}, [{key: "x", name: "X", symbol: "x", rate: 0}]), 10, "cr", "x"), 0);
  });
  test("an exchange is two entries that cancel in credits", () => {
    const book = {balances: {cr: 100}, entries: []};
    assert.equal(ledger.exchange(book, list, 10, "cr", "sol"), 5);
    assert.equal(book.entries.length, 2);
    assert.equal(ledger.total(book, list, "in"), 0);
    assert.equal(ledger.worth(book, list), 100);
  });
});
