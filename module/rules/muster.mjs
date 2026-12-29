/**
 * Mustering Out: leaving a career. The employer's Satisfaction roll (Getting Out for the Criminals), what the leaving
 * does to the character, one benefit for each term served (cash or a Material Benefit), and the career going into the
 * character's record. A port of the app's `muster`.
 *
 * Gear a career issued stays with the character, as it does in the app now. Gear with security codes is noted as
 * possibly deactivated, and the sentence "all issued gear is returned" is dropped from the career's own text.
 */
import {careerContext, enterCareer, giveTalent} from "./career.mjs";
import {applyEffect} from "./effects.mjs";
import {applyBenefit} from "./benefits.mjs";
import {applyResult} from "./term.mjs";
import {createGear} from "./starting-gear.mjs";
import {rollTogether} from "./prompts.mjs";

const rowFor = (rows, roll) => rows.find(r => roll >= r.lo && roll <= r.hi) ?? rows.at(-1);
const CODES = /encrypt|biometric|security code|secure comms|warrant of office/i;
const NOT_CODED = /disguise|security kit|storage|cover identity/i;
const CODED_NOTE = "Security codes may have been deactivated at Mustering Out.";
const RETURNED = /\ball issued gear is (?:to be )?returned\b(?:, and )?\.?/i;

const hasCodes = item => !NOT_CODED.test(item.name) && CODES.test(`${item.name} ${item.d} ${item.mech}`);

/** Career text without its "all issued gear is returned" sentence, because the gear is kept. */
const keepGear = lines => lines
  .map(x => RETURNED.test(x) ? x.replace(RETURNED, "").trim().replace(/^[a-z]/, m => m.toUpperCase()) : x)
  .filter(Boolean);

/** Say which issued gear is kept, and note the security codes on the gear that has them. */
function keepIssued(ch, S, line) {
  const kept = ch.items.filter(i => i.issued === S.name);
  if ( !kept.length ) return;
  for ( const item of kept ) {
    if ( hasCodes(item) && !(item.d || "").includes(CODED_NOTE) ) item.d = [item.d, CODED_NOTE].filter(Boolean).join(" ");
  }
  line.push(`Issued gear kept: ${kept.map(i => i.name).join(", ")}`);
}

const plus = n => `${n > 0 ? "+" : ""}${n}`;

/**
 * Leave the character's career.
 * @param {object} ch   The character, in a career.
 * @param {object} ctx  `context()` from chargen.mjs plus `careers`, `talents`, `stressors`.
 * @param {object} [o]  `{take}`: "cash" or "material" to settle what each benefit is; otherwise it is a roll.
 */
export function musterOut(ch, ctx, o = {}) {
  const S = ch.career;
  if ( !S ) return;
  const {d, choose} = ctx;
  const career = ctx.careers[S.id];
  const gear = ctx.gear ?? createGear({weapons: ctx.weapons, armor: ctx.armor, items: ctx.items, cards: ctx.cards}, d);
  const here = careerContext(ch, S, {...ctx, gear});
  here.where = career.name;
  const line = [];
  const entry = {t: S.id === "university" ? "Graduation" : S.id === "incarceration" ? "Release" : `Mustering Out: ${career.name}`, age: ch.age, lines: line};
  ch.history.push(entry);

  // The Satisfaction roll: the Rank reached, the record of Merits and Demerits, and the organization's own modifier.
  const officer = /officer/i.test((career.ranks[S.ladder] || {}).title) ? 1 : 0;
  const rankBonus = S.id === "incarceration" ? 0 : (S.rank <= 3 ? 0 : S.rank <= 6 ? 1 : 2) + officer;
  const record = Math.max(-3, Math.min(3, S.merits - S.demerits));
  const own = (S.id === "criminals" && here.subx && here.subx.out) || 0;
  const rolled = S.fired ? 0 : d(10, `${S.id === "criminals" ? "Getting Out" : "Employer Satisfaction"}, with your Rank and record`, {table: career.satisfy.map(x => [x.lo, Math.min(x.hi, 99), x.name]), mod: rankBonus + record + own});
  const total = S.fired ? 2 : rolled === 1 ? 1 : Math.max(1, rolled + rankBonus + record + own);
  const row = rowFor(career.satisfy, Math.min(total, 98));

  here.payOn = 0;
  if ( S.fired ) line.push(`Contract terminated: ${row.name}, with no Satisfaction roll`);
  else {
    line.push(`${S.id === "criminals" ? "Getting Out" : "Satisfaction"}: rolled ${rolled}${rankBonus ? `, Rank +${rankBonus}` : ""}${record ? `, record ${plus(record)}` : ""}${own ? `, organization ${plus(own)}` : ""}: ${row.name}`);
  }
  const result = applyResult(ch, here, keepGear(row.lines), career.name);
  entry.story = result.story;
  line.push(...result.out);

  // One benefit for each term: from the career's own table, or the tier the Satisfaction roll reached.
  here.payOn = 1;
  const die = row.die || 10;
  const paysCash = S.id !== "university" && (career.tiers ? career.tiers.flat() : career.muster || []).some(r => /\d/.test(r.cash));
  if ( S.id !== "university" && !paysCash ) line.push("This career page has no Cash values, so the benefits are items");
  const tier = career.tiers ? career.tiers[Math.min(career.tiers.length - 1, career.satisfy.indexOf(row))] : null;
  const table = tier || career.muster;
  const cashOk = table && table.some(r => /\d/.test(r.cash));
  const items = Array.from({length: table ? S.terms : 0}, (x, i) => ({sides: tier ? 10 : die, label: `Benefit ${i + 1} of ${S.terms}`, info: {table: table.map(r => [r.lo, r.hi, `${r.item}${cashOk && /\d/.test(r.cash) ? `, or ${r.cash}` : ""}`])}}));
  const rolls = rollTogether(d, items, "Mustering Out benefits, one for each term");
  for ( const roll of rolls ) {
    const benefit = rowFor(table, roll);
    const cash = cashOk && S.id !== "university" && (o.take === "cash" || o.take !== "material" && choose(["Cash", "Material Benefit"], `Benefit ${roll}: ${/\d/.test(benefit.cash) ? benefit.cash : "nothing"} in cash, or ${benefit.item}`) === "Cash");
    if ( cash ) {
      if ( /\d/.test(benefit.cash) ) line.push(`Benefit ${roll}, cash: ${applyEffect(ch, `+${benefit.cash}`, here, career.name).join("; ")}`);
      else line.push(`Benefit ${roll}: nothing`);
    } else {
      const made = [];
      applyBenefit(ch, here, benefit.item, made, "Mustering Out");
      line.push(`Benefit ${roll}: ${made.join("; ") || benefit.item}`);
    }
  }
  if ( S.findings && (S.id === "recon" || S.id === "academics") ) (ch.perks ??= []).push({text: `Academics: ${S.findings} Findings`});

  keepIssued(ch, S, line);
  if ( S.id === "incarceration" ) {
    ch.record = ch.record || true;
    if ( S.full ) giveTalent(ch, "INCARCERATION", "incarceration", line, here);
  }
  entry.left = row.name;
  ch.careers.push({
    id: S.id, name: career.name, assign: S.assign, sub: S.sub, terms: S.terms, years: ch.age - S.from + (S.slept || 0), rank: S.rank,
    title: (career.ranks[S.ladder] || {rows: []}).rows[S.rank - 1]?.title || "", left: row.name, ...(S.fired ? {fired: 1} : {})
  });

  // Leaving University or Incarceration goes back to the career that was waiting.
  const back = S.back;
  ch.career = null;
  if ( back && back.id === "university" ) { ch.career = back; musterOut(ch, ctx, o); return; }
  if ( back ) enterCareer(ch, back.id, ctx, {back});
}
