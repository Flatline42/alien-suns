/**
 * What a rank, or a Mustering Out roll, gives: "Mechanical Kit (Reliable (Industrial), Good). Gain one Spacer Contact."
 * Each line is an effect (read by effects.mjs), a piece of gear (made by starting-gear.mjs), a standing asset (a share,
 * a berth voucher, a safehouse) or just something to write down as a perk. A port of the app's `Gen.benefit` and
 * `Effects.asset`. Pure functions with the dice handed in.
 */
import {nameKey, normalize} from "./skill-names.mjs";
import {applyEffect} from "./effects.mjs";

/** Words that mark a line as a standing asset rather than something carried. */
const ASSET_WORDS = /share|voucher|insurance|pension|member|berth|license|certificate|credential|clearance|identity|residence|safehouse|studio|retainer|sponsor|stock|annuity|grant|reference|distinction|locker|alliance|privileges|residuals|chit|key|pass|sinecure|lease/i;
const GEAR_CONDITION = "(?:New|Good|Mint|Used|Worn|Pristine|Shabby)";
const COUNTS = {one: 1, two: 2, three: 3, a: 1, an: 1};

/** Write down an asset: a name, what it is (from a gear card or the item list) and where it came from. */
export function addAsset(ch, gear, name, from) {
  const ref = gear.findRef(name), x = ref && ref.x.own ? ref.x : null, card = gear.findCard(name);
  (ch.assets ??= []).push({
    n: name, d: card ? card.desc + (card.mech ? `\n${card.mech}` : "") : x ? x.d || "" : "", price: x ? x.price : 0, from: from || ""
  });
}

/** Split a line at the commas and "and"s that start a new thing, leaving brackets alone. */
function segments(x) {
  const parts = [];
  let depth = 0, word = "";
  for ( let i = 0; i < x.length; i++ ) {
    const c = x[i];
    if ( c === "(" ) depth++;
    if ( c === ")" ) depth--;
    const rest = x.slice(i);
    if ( !depth && /^(?:, and |, | and |; )(?=(?:an? |one |two |\+|[A-Z]))/.test(rest) && !/^ and [A-Z]\w+ in\b/.test(rest) ) {
      parts.push(word);
      word = "";
      i += /^(?:, and |, | and |; )/.exec(rest)[0].length - 1;
      continue;
    }
    word += c;
  }
  parts.push(word);
  if ( (/[+-]\d/.test(x) && !new RegExp(`\\(.*${GEAR_CONDITION}\\)`).test(x)) || /\bor \+|^Roll|checks? made|\d uses/.test(x) ) return [x];
  return parts.map(s => s.trim()).filter(Boolean);
}

/**
 * Do what one benefit text says.
 * @param {object} ctx  Career context: `{d, choose, resolve, career, gear, ...}`; `gear` is from createGear.
 * @param {string[]} out  Lines for the history.
 * @param {string} [source]  "Rank 3", or a Mustering Out roll.
 */
export function applyBenefit(ch, ctx, text, out, source) {
  const from = `${ctx.career.name}${source ? `, ${source}` : ""}`;
  const t = normalize(text).replace(/\u2502/g, "|").replace(/\*+/g, "");
  ch.perks ??= [];
  ch.todo ??= [];
  if ( /^Nothing/i.test(t) && !/owe/.test(t) ) { out.push(t); return; }
  const gear = ctx.gear;
  for ( const raw of t.split("\n") ) {
    const x = raw.replace(/^Gain (?=[+-]?\d)/, "")
      .replace(/^(Endowment|Veteran's Endowment|Retirement|Owner-Operator|Chair|[A-Z][\w -]{3,24}): *(?=\S)/, m => (/^(Presentation|Officer)/.test(m) ? m : "")).trim();
    if ( !x ) continue;
    if ( /Choose any two other Material Benefits/i.test(x) ) {
      const options = ctx.career.muster.slice(0, 11);
      for ( let i = 0; i < 2; i++ ) {
        const pick = ctx.choose(options, `Material Benefit of your choice, ${i + 1} of 2`);
        applyBenefit(ch, ctx, pick.item.replace(/Reliable \(Military\), \w+/, "High-End, Mint"), out, source);
      }
      out.push(...applyEffect(ch, "+1D10 Fame and Authority", ctx));
      continue;
    }
    for ( let s of segments(x) ) {
      s = s.replace(/\.$/, "");
      const replaced = /,? in place of (?:the )?(.*)$/i.exec(s);
      if ( replaced ) {
        s = s.slice(0, replaced.index);
        const old = nameKey(s).replace(/ (minor|standard|regular|major|full)$/, "");
        const i = ch.assets.findIndex(a => nameKey(a.n).startsWith(old));
        if ( i >= 0 ) ch.assets.splice(i, 1);
      } else if ( /^in place of/i.test(s) ) {
        const last = ch.assets.at(-1), base = last && nameKey(last.n).split(" ")[0];
        const i = ch.assets.findIndex(a => a !== last && nameKey(a.n).startsWith(base));
        if ( i >= 0 ) ch.assets.splice(i, 1);
        continue;
      }
      if ( /^(?:one|two|an?|three|\d) .*\b(?:Ally|Allies|Contacts?|Enem\w+)\b/i.test(s) ) {
        out.push(...applyEffect(ch, `Gain ${s[0].toLowerCase()}${s.slice(1)}`, ctx, from));
        continue;
      }
      if ( /[+-]?\d+D\d+|^[+-]\d|^\d[\d,]*cr\b|\d+cr signing|Gain |^Roll|^Your |You owe|for any skill/i.test(s)
        && !/uses|^\S.*\((?:[^()]|\([^)]*\))*, (?:New|Good|Mint|Used|Worn|Pristine|Shabby)\)/i.test(s) ) {
        const perks = ch.perks.length, todo = ch.todo.length;
        const lines = applyEffect(ch, s, ctx, from);
        out.push(...lines);
        if ( !lines.length && ch.perks.length === perks && ch.todo.length === todo ) ch.perks.push({text: `${from}: ${s}`});
        continue;
      }
      const parsed = gear.parseGear(s), ref = parsed.n && gear.findRef(parsed.n);
      if ( ref && (ref.t !== "item" || !ref.x.own) && (parsed.q || parsed.c || nameKey(parsed.n) === ref.k || s.length < 45)
        && !/authority|access|requisition|issued at/i.test(s) ) {
        const made = gear.addItem(ch, s, {});
        if ( made ) out.push(`Gear: ${made}`);
        continue;
      }
      const card = s.length < 70 && gear.findCard(s.replace(/^(?:one|two|three|an?|\d) /i, ""));
      if ( new RegExp(`\\((?:[^()]|\\([^)]*\\))*${GEAR_CONDITION}\\)`).test(s) ) {
        const made = gear.addItem(ch, s, {});
        if ( made ) out.push(`Gear: ${made}`);
        continue;
      }
      if ( ref || card || (ASSET_WORDS.test(s) && s.length < 90 && !/authority|access/i.test(s)) ) {
        const lead = /^(?:(one|two|three|an?|\d) )/i.exec(s);
        const n = lead ? COUNTS[lead[1].toLowerCase()] || Number(lead[1]) : 1;
        const name = s.slice(lead ? lead[0].length : 0).replace(/, (\d+)$/, "");
        const each = Number((/, (\d+)$/.exec(s) || [0, 1])[1]);
        for ( let i = 0; i < Math.min(5, n * each); i++ ) addAsset(ch, gear, name.replace(/\.$/, ""), from);
        out.push(s);
        continue;
      }
      ch.perks.push({text: `${from}: ${s}`});
      out.push(s);
    }
  }
}

/** Pay out the bonuses of ranks `from` to `to` on the character's rank table, each rank once. */
export function rankBonus(ch, ctx, S, from, to, out) {
  const ladder = ctx.career.ranks[S.ladder];
  if ( !ladder ) return;
  S.paid = S.paid || {};
  for ( let r = from; r <= to; r++ ) {
    const key = `${S.ladder}:${r}`;
    if ( S.paid[key] ) continue;
    S.paid[key] = 1;
    const row = ladder.rows[r - 1];
    if ( !row ) continue;
    for ( const x of [ladder.auto, ...row.bonus] ) {
      if ( x && !/^N\/A|^None|^Other possible/i.test(x) ) applyBenefit(ch, ctx, x, out, `Rank ${r}`);
    }
  }
}
