/**
 * What a line of a table result does to a character: "-1D10 Fame.", "+1D10x100cr.", "Gain one Ally: a relative in
 * government.", "Gain Language (select).", "Promoted 1 Rank.", "Roll once on the Injury Table." The pages write these in
 * plain English, so the lines are read with patterns. A port of the app's `Effects.line`. Pure functions, no Foundry
 * globals. Compared with the web companion app in tests/origins.oracle.test.mjs (every line of the life tables and Traits)
 * and tests/term.oracle.test.mjs (every line of the careers' results).
 *
 * The patterns run in the app's order and each removes the words it has dealt with, so what a later pattern sees is what
 * is left. What remains that still looks like an instruction is put on the character's `todo` list for the player to
 * do by hand, which is also what the app does.
 *
 * `ctx` is the context from `context()` in chargen.mjs; during a career it also has what `careerContext()` in career.mjs
 * adds (the career, Assignment, rank record `S`, `promote`...). Branches that need something it lacks do nothing.
 */
import {nameKey, normalize} from "./skill-names.mjs";
import {ATTRIBUTE_ORDER, gainSkill} from "./chargen.mjs";
import {countOf, rollText} from "./dice-text.mjs";
import {rollTogether} from "./tape.mjs";
import {addAsset, createGear} from "./starting-gear.mjs";
import {rebuiltPart} from "./enh.mjs";

export {countOf, rollText};

const EARBUD_SIDES = [[1, 2, "Only the left side works"], [3, 4, "Only the right side works"], [5, 6, "Both sides work"], [7, 7, "Both sides cut in and out"],
  [8, 8, "The left one is missing"], [9, 9, "The right one is missing"], [10, 10, "Both sides work, one louder than the other"]];
const EARBUD_SHAPE = [[1, 2, "chewed"], [3, 4, "tangled"], [5, 6, "worn"], [7, 9, "in good shape"], [10, 10, "like new"]];

/** The pair of earbuds among the Personal Effects: which sides work, and what shape they are in. */
function rollEarbuds(d) {
  const [sides, shape] = rollTogether(d, [
    {sides: 10, label: "Earbuds: which sides work", info: {table: EARBUD_SIDES}}, {sides: 10, label: "Earbuds: what shape they are in", info: {table: EARBUD_SHAPE}}
  ], "A pair of earbuds");
  const at = (table, n) => table.find(x => n >= x[0] && n <= x[1])[2];
  return `A pair of earbuds, ${at(EARBUD_SHAPE, shape)}. ${at(EARBUD_SIDES, sides)}.`;
}

/** Attribute names as the pages write them, by their key: "strength", "str", "looks", "education". */
const ATTRIBUTE_BY_KEY = Object.fromEntries(ATTRIBUTE_ORDER.map(a => [nameKey(a), a]));
Object.assign(ATTRIBUTE_BY_KEY, {
  str: "Strength", sta: "Stamina", agil: "Agility", dex: "Dexterity", soc: "Social Background", looks: "Physical Looks",
  education: "General Education", int: "Intellect", conv: "Conviction"
});
const ATTRIBUTE_NAME = "(Strength|Stamina|Dexterity|Agility|Intellect|Recall|General Education|Intuition|Conviction|Empathy|Risk Profile|Composure|Physical Looks|Looks|Social Background|STR|STA|AGIL|DEX|Soc)\\b";
const AMOUNT = "([+-]?\\s?\\d+D\\d+|[+-]\\s?\\d+)";
const SITUATION = /^\s*(?:rolls?|checks?)?\s*(?:when|while|with(?!in\s*$)|within|among|in the dark|if|made|against|per |for |on (?:your|a|any)|\((?!your|select|class|home|colonial|ground))/i;
/** Combat skills "Gain a Combat Skill of your choice" picks from. */
const COMBAT_SKILLS = ["Knife Fighting", "Blade Weapons", "CFT", "PMFT", "Hand to Hand", "Boxing", "Brawling"];

const pad = n => n.toLocaleString("en-US");
let counter = 0;
const newId = () => `effect${++counter}`;

/* -------------------------------------------- */
/*  Injuries, addictions and Conditions         */
/* -------------------------------------------- */

const INJURY_TYPES = [[1, "Radiological"], [2, "Toxic / Poison / Venom"], [3, "Ballistic"], [5, "Puncture"], [7, "Blunt"], [8, "Cut / Slash"], [9, "Thermal"], [10, "Corrosive"]];
const INJURY_LOCATIONS = [
  ["Skull / Face", "Physical Looks"], ["Neck / Throat", "Stamina"], ["Right Shoulder / Clavicle", "Strength"], ["Left Shoulder / Clavicle", "Strength"],
  ["Chest", "Stamina"], ["Abdomen", ""], ["Pelvis / Hips", "Agility"], ["Right Thigh / Knee / Foot", "Agility"], ["Left Thigh / Knee / Foot", "Agility"],
  ["Hand / Wrist", "Dexterity"]
];

/**
 * An injury rolled during character generation: its type, where it is and how bad. Radiation and toxins hit the whole
 * body. Bad ones cost Health or an attribute, and the worst are rebuilt or regrown. Writes `injuries`; returns the text.
 * @param {string} [type]  A named type ("Ballistic"); rolled if not given.
 * @param {number} [mod]   Added to the Severity roll.
 */
export function injury(ch, type, mod, ctx) {
  const {d} = ctx;
  const given = type ? (INJURY_TYPES.find(t => nameKey(t[1]).startsWith(nameKey(type).slice(0, 5))) || [0, type])[1] : "";
  const whole = x => /Radio|Toxic/.test(x);
  const asked = [];
  if ( !given ) asked.push({sides: 10, label: "Injury type", info: {table: INJURY_TYPES.map((t, i) => [i ? INJURY_TYPES[i - 1][0] + 1 : 1, t[0], t[1]])}});
  if ( !whole(given) ) asked.push({sides: 10, label: "Where on the body", info: {table: INJURY_LOCATIONS.map((x, i) => [i + 1, i + 1, x[0]])}});
  asked.push({sides: 10, label: "How bad: Severity", info: {mod: mod || 0}});
  const dice = rollTogether(d, asked, "You were injured");
  let kind = given || INJURY_TYPES.find(t => dice[0] <= t[0])[1];
  if ( kind === "Thermal" ) kind = d(10, "Thermal injury: 1-5 heat, 6-10 cold") <= 5 ? "Thermal (Heat)" : "Thermal (Cold)";
  const location = whole(kind) ? ["Whole body", ""] : INJURY_LOCATIONS[dice[given ? 0 : 1] - 1].slice();
  if ( location[0] === "Hand / Wrist" ) location[0] = `${d(10, "Which hand: odd right, even left") % 2 ? "Right" : "Left"} Hand / Wrist`;
  const severity = Math.max(1, Math.min(10, dice.at(-1) + (mod || 0)));
  const category = severity <= 5 ? 1 : severity <= 7 ? 2 : severity - 5;
  const lost = [0, 0, 1, 3, 4, 5][category];
  let effect = "no lasting effect";
  if ( lost ) {
    if ( !location[1] ) {
      ch.healthLoss = (ch.healthLoss || 0) + lost;
      effect = `Health -${lost}`;
    } else {
      let points = 0;
      points = rollTogether(d, Array.from({length: lost}, () => ({sides: 10, label: `${location[1]} lost to the injury`})), "The injury cost an Attribute").reduce((a, b) => a + b, 0);
      const was = ch.attr[location[1]];
      ch.attr[location[1]] = Math.max(1, was - points);
      effect = `${location[1]} ${was} to ${ch.attr[location[1]]}`;
    }
  }
  if ( category === 5 ) {
    const background = ch.attr["Social Background"];
    const quality = background <= 25 ? "Knock-off" : background <= 50 ? "Cheap" : "Standard";
    effect += background >= 76 ? "; regrown, with no scarring" : `; rebuilt with ${quality} Quality Cybernetics`;
    if ( background < 76 && ctx.enh ) effect += rebuiltPart(ch, location[0], quality, ctx);
  } else if ( category >= 2 ) effect += "; scarred";
  const text = `CAT-${category} ${kind} injury, ${location[0]}: ${effect}`;
  // A Category 1 injury leaves nothing to remember, so it is not kept on the list.
  if ( category > 1 ) (ch.injuries ??= []).push(text);
  return text;
}

const addictionCap = text => Number((/(\d)/.exec(text) || [0, 5])[1]);

/** A random Addiction, or one the character has getting worse. */
export function addiction(ch, ctx, level = 3) {
  const a = ctx.addictions[ctx.d(10, "Addiction", {table: ctx.addictions.map((x, i) => [i + 1, i + 1, x.c[0]])}) - 1].c;
  const cap = addictionCap(a[3]);
  ch.addictions ??= [];
  const has = ch.addictions.find(x => x.n === a[0]);
  if ( has ) {
    has.cat = Math.min(cap, has.cat + 1);
    return `${has.n} Addiction rises to CAT-${has.cat}`;
  }
  ch.addictions.push({n: a[0], cat: Math.min(level, cap), cap, pot: a[2], wd: a[4], cost: a[5]});
  return `Addiction: ${a[0]} (CAT-${Math.min(level, cap)})`;
}

/** A random psychological Condition, in its Minor or Serious form. */
export function condition(ch, ctx, form = "Serious") {
  const {d} = ctx;
  const roll = d(10, `Condition (${form})`, {table: ctx.conditions.map((x, i) => [i + 1, i + 1, x.c[0]])}), c = ctx.conditions[roll - 1].c;
  if ( roll === 10 ) return form === "Minor" ? "Condition: It Passes" : condition(ch, ctx, "Minor");
  ch.conditions ??= [];
  const has = ch.conditions.find(x => x.n === c[0]);
  if ( has ) {
    if ( has.f === "Minor" ) { has.f = "Serious"; has.e = c[2]; }
    return `Condition: ${c[0]} (${has.f})`;
  }
  ch.conditions.push({n: c[0], f: form, e: form === "Minor" ? c[1] : c[2]});
  let extra = "";
  if ( c[0] === "Dependence" ) extra = `; ${addiction(ch, ctx, form === "Minor" ? 2 : 3)}`;
  if ( c[0] === "Emotional Numbing" ) {
    let lost = 0;
    lost = rollTogether(d, Array.from({length: form === "Minor" ? 1 : 2}, () => ({sides: 10, label: "Empathy lost to Emotional Numbing"})), "Emotional Numbing").reduce((a, b) => a + b, 0);
    ch.attr.Empathy = Math.max(1, ch.attr.Empathy - lost);
  }
  if ( c[0] === "Depressive Episode" ) ch.attr.Conviction = Math.max(1, ch.attr.Conviction - (form === "Minor" ? 5 : 10));
  return `Condition: ${c[0]} (${form})${extra}`;
}

/* -------------------------------------------- */
/*  The line reader                             */
/* -------------------------------------------- */

/**
 * Do what a line says to the character, and say what happened.
 * @param {object} ch      A character in the app's shape.
 * @param {string} text    One line of a result.
 * @param {object} ctx     `{d, choose, resolve, ...}` as from `context()` in chargen.mjs, and in a career the career context.
 * @param {string} [src]   Where it came from, kept with the people it adds ("Family").
 * @returns {string[]}  What happened, as lines for the history.
 */
export function applyEffect(ch, text, ctx, src = "") {
  const {d, choose} = ctx;
  let label = "";
  const out = [];
  const say = line => { if ( line ) out.push(line); };
  const apply = (line, source = src) => applyEffect(ch, line, ctx, source);
  const gain = (name, options) => gainSkill(ch, name, ctx, options);
  const roll = amount => rollText(amount, d, label);
  const skillOf = name => ctx.resolve(name);
  const note = original => ctx.note && ctx.note(original);
  let t = normalize(text).replace(/^\u2022\s*/, "").replace(/\bGain (?=[+-]\d)/g, "");
  const original = t;
  label = original.length > 90 ? `${original.slice(0, 87)}...` : original;
  ch.todo ??= [];

  // Each pattern removes what it has dealt with. Returning false keeps the text.
  const eat = (pattern, handle) => { t = t.replace(pattern, (...args) => (handle(...args) === false ? args[0] : " ")); };

  // Choices and sub-rolls written into the line.
  if ( /Choose one:/i.test(t) ) {
    const [before, after] = t.split(/Choose one:\s*/i);
    const options = after.split(/(?<=\.)\s+(?=[A-Z][A-Za-z' ,]{2,40}: )/);
    const chosen = choose(options, "Choose one", x => x.split(":")[0]);
    if ( before.trim() ) apply(before).forEach(say);
    say(`Chose: ${chosen.split(":")[0]}`);
    return out.concat(apply(chosen.slice(chosen.indexOf(":") + 1)));
  }
  let m;
  if ( (m = /Roll 1D10[:.]\s*(?:on )?(?=\d)/i.exec(t)) && /\d+(?:-\d+)?:/.test(t) ) {
    const before = t.slice(0, m.index);
    const options = t.slice(m.index + m[0].length).split(/(?=\b\d+(?:-\d+)?: )/).map(x => {
      const g = /^(\d+)(?:-(\d+))?:\s*(.*)$/s.exec(x.trim());
      return g && [Number(g[1]), Number(g[2] || g[1]), g[3]];
    }).filter(Boolean);
    const r = d(10, "Roll 1D10", {table: options});
    const found = options.find(x => r >= x[0] && r <= x[1]);
    if ( before.trim() ) apply(before).forEach(say);
    if ( found ) {
      say(`Rolled ${r}: ${found[2].replace(/[,;.]\s*$/, "")}`);
      apply(found[2].replace(/^(\d)/, "+$1")).forEach(say);
    }
    return out;
  }
  eat(/Roll 1D10\. On a 1-3 you were[^:.]*: enter Incarceration at the end of this term\.?/i, () => {
    const r = d(10, "Trial: 1-3 convicted", {table: [[1, 3, "Convicted"], [4, 10, "Not convicted"]]});
    say(`Rolled ${r}: ${r <= 3 ? "convicted" : "not convicted"}`);
    if ( r <= 3 ) ctx.jail = true;
  });
  eat(/\(?enter Incarceration at the end of this term[^.]*\.?/i, () => {
    ctx.jail = true;
    if ( /\+1 on the Sentence/i.test(original) ) ctx.sentMod = 1;
    say("Convicted");
  });
  eat(/(?:you )?may not roll for Advancement this term(?:, unless your (Complicity|Fame) is (\d+) or higher)?\.?/i, (all, what, n) => {
    const value = what === "Fame" ? ch.fame : ((ch.talents.find(x => /Code of Silence/.test(x.n)) || {}).v || 0);
    ctx.adv = !!(what && value >= Number(n));
    say(ctx.adv ? `Advancement roll kept (${what} ${value})` : "No Advancement roll this term");
  });
  eat(/(?:you )?may roll for Advancement(?: this term)?(?: \(Step 6\))?\.?/i, () => { ctx.adv = true; });
  eat(/([+-]\d+) to your next Advancement roll/ig, (all, n) => { ctx.advMod = (ctx.advMod || 0) + Number(n); say(`Advancement ${n}`); });
  eat(/Promoted (\d+) Ranks?(?: \([^)]*\))?/ig, (all, n) => { if ( ctx.promote ) say(ctx.promote(Number(n))); });
  eat(/Demoted (\d+) Ranks?(?: \([^)]*\))?/ig, (all, n) => {
    if ( ctx.S && ctx.S.rank === 1 && /If you were already Rank 1, (?:your contract is terminated|you are let go)/i.test(original) ) {
      ctx.fired = true;
      ctx.adv = false;
      say("Already Rank 1: your contract is terminated");
      if ( /Non-Compete/i.test(original) ) note("Non-Compete Order");
      return;
    }
    if ( ctx.promote ) say(ctx.promote(-n));
  });
  eat(/Stroke of Luck\.?/i, () => {
    if ( !ctx.S || ctx.S.id !== "streets" ) return false;
    ctx.luck = true;
    say("Stroke of Luck: you may leave The Streets");
  });
  eat(/([+-])\s?(\d+) (Merit|Demerit)s?/ig, (all, sign, n, what) => {
    const key = /^m/i.test(what) ? "merits" : "demerits";
    ctx[key] = Math.max(0, (ctx[key] || 0) + (sign === "-" ? -n : Number(n)));
    say(`${sign}${n} ${what}${n > 1 ? "s" : ""}`);
  });
  eat(/Remove one Demerit/i, () => { ctx.demerits = Math.max(0, (ctx.demerits || 0) - 1); say("One Demerit removed"); });
  eat(/([+-]\d+|\d+) years? (?:to|from) your Sentence/ig, (all, n) => { ctx.sentence = (ctx.sentence || 0) + Number(n); say(`Sentence ${n} years`); });
  eat(/Gain a Record\b|you gain a Record\b/ig, () => { ch.record = true; say("Gained a Record"); });
  eat(/Your Record is Sealed/i, () => { ch.record = "Sealed"; say("Record is Sealed"); });
  eat(/Your Record is removed(?:, you are no longer on Parole)?,?( and)?/i, () => { ch.record = false; ctx.parole = false; say("Record removed"); });

  // Stress, Fame, Heat.
  eat(/Reduces? Stress by up to[^.]*|[+-]?\d+D\d+ Stress (?:each|per|for)[^.]*|Reduces? Stress by -?\d+D\d+ when[^.]*/ig, () => note(original));
  eat(/Reduces? (?:your )?Stress by -?(\d+D\d+|\d+)/ig, (all, n) => {
    const was = ch.stress;
    if ( !was ) { say("No Stress to remove"); return; }
    ch.stress = Math.max(0, was - roll(n));
    say(`Stress ${was} to ${ch.stress}`);
  });
  eat(/([+-]?)\s?(\d+D\d+|\d+) Stress(?: \(([^)]*)\))?/ig, (all, sign, n, why) => {
    const value = roll(n), was = ch.stress;
    if ( sign === "-" ) ch.stress = Math.max(0, was - value);
    else {
      ch.stress = Math.min(100, was + value);
      if ( why ) ctx.last = why;
    }
    say(`Stress ${sign === "-" ? "-" : "+"}${value}${why ? ` (${why})` : ""}`);
    if ( ch.stress >= 100 && sign !== "-" ) {
      say(condition(ch, ctx, "Serious"));
      ch.stress = 90;
    }
  });
  const fameOrHeat = (key, sign, n) => {
    const value = roll(n) * (sign === "-" ? -1 : 1);
    ch[key] = key === "heat" ? Math.max(0, ch[key] + value) : ch[key] + value;
    say(`${key[0].toUpperCase()}${key.slice(1)} ${value >= 0 ? "+" : ""}${value}`);
  };
  eat(/([+-]?)\s?(\d+D\d+|\d+) (?:to |in )?(Fame|Heat)( and Authorit\w*)?(?: in [^.,)]*(?:, permanent)?)?/ig, (all, sign, n, what, authority) => {
    fameOrHeat(what.toLowerCase(), sign, n);
    if ( authority ) say(gain("Authority", {add: roll(n)}));
  });
  eat(/Fame drops by (\d+D\d+)/i, (all, n) => fameOrHeat("fame", "-", n));
  eat(/([+-]) ?(\d+D\d+|\d+) (?:to )?(Authority) and (?:Fame|Heat)/ig, (all, sign, n) => { say(gain("Authority", {add: roll(n)})); });

  // Goods the character owns: "Trade Stock worth 1D10x500cr" becomes an item with a price, and that is all the line does.
  if ( /worth (?:up to )?\d+D\d+x[\d,]+ ?cr/i.test(t) && !/Lose/.test(t) ) {
    const value = roll(/worth (?:up to )?(\d+D\d+x[\d,]+)/i.exec(t)[1]);
    (ch.items ??= []).push({
      id: newId(), name: t.split(/ worth|,|\. /)[0].replace(/^(?:A|An|You find that your childhood) /, ""),
      qty: 1, q: "Standard", c: "Used", mass: 0, price: value, d: original, mech: ""
    });
    return [`Goods worth ${pad(value)}cr`];
  }
  if ( /usable once|Recruitment roll|DM to selected|Permanent -\d+ to all|when used/i.test(t) ) {
    note(original);
    say(original.split(". ")[0]);
    t = t.replace(/[+-]\d+ (?:DM )?to [^.]*/g, " ").replace(/you start it at Rank 2/, " ");
  }

  // Odds and ends of wording on the pages.
  t = t.replace(/Social Standing/g, "Social Background")
    .replace(/Local Expert \((?:your|the) [^)]*?(colony|settlement|territory)[^)]*\)/gi, "Local Expert ($1)")
    .replace(/Take a Cut \/ Slash/g, "Take a Cut").replace(/\[Survival\] Skill of your choice/gi, "[Survival]").replace(/ \(if any\)/, ".");
  eat(/([+-])(\d+D\d+|\d+) Complicity/ig, (all, sign, n) => {
    const talent = ch.talents.find(x => /Code of Silence/.test(x.n));
    if ( !talent ) return;
    const was = talent.v;
    talent.v = Math.max(0, Math.min(100, talent.v + (sign === "-" ? -1 : 1) * roll(n)));
    say(`Complicity ${was}% to ${talent.v}%`);
  });
  eat(/([+-]\d+) Findings?(?: \(minimum 0\))?/ig, (all, n) => { ctx.findings = Math.max(0, (ctx.findings || 0) + Number(n)); say(`Findings ${n}`); });
  eat(/Lose your most valuable item, or/i, () => 0);
  eat(/^(.*)(\d+D\d+x\d+cr)(.*)$/, all => {
    if ( !/most valuable item, or/i.test(original) ) return false;
    const value = Math.min(ch.cash, roll(/\d+D\d+x\d+/.exec(original.split("valuable item")[1])[0]));
    ch.cash -= value;
    say(`Lost ${value}cr`);
    return " ";
  });
  eat(/Lose all of your cash(, and your most valuable item)?/i, (all, item) => {
    say(`Lost all cash (${ch.cash.toLocaleString("en-US")}cr)`);
    ch.cash = 0;
    if ( item ) {
      const dearest = ch.items.slice().sort((p, q) => q.price - p.price)[0];
      if ( dearest ) { ch.items.splice(ch.items.indexOf(dearest), 1); say(`Lost ${dearest.name}`); }
    }
  });
  eat(/(\d+D\d+(?:\+\d+)?) ?x Tier cr (?:signing )?bonus/i, (all, n) => {
    const value = roll(n) * (ctx.tier || 100);
    ch.cash += value;
    say(`+${pad(value)}cr`);
  });
  eat(/([+-]\d+) to your Getting Out roll(?: this term)?/i, (all, n) => { ctx.outMod = Number(n); say(`Getting Out ${n}`); });
  eat(/Lose all Sponsors/i, () => { ch.assets = (ch.assets ?? []).filter(x => !/Sponsor/.test(x.n)); say("All Sponsors lost"); });
  eat(/If you continue, you may move to a Network[^.]*/i, () => note(original));
  eat(/([+-]\d+) to your Day Work skill/i, (all, n) => {
    say(gain(ctx.dayWork || choose(["Dock Worker", "Mechanical", "Agriculture (Colonial)"], "Day Work: choose a trade"), {add: Number(n)}));
  });
  eat(/([+-]\d+) to any one Advanced Education skill[^.]*/i, (all, n) => {
    const table = ctx.career && ctx.career.personal[3];
    say(table && gain(choose(table.rows.filter(Boolean), "Choose a skill from the table"), {add: Number(n)}));
  });
  eat(/([+-]\d+) to any (Ship Ops) or (Trades) skill/i, (all, n) => {
    say(gain(choose(ctx.skills.filter(x => /Ship Ops|Trade/.test(x.c)), "Choose a Ship Ops or Trade skill", x => x.n).n, {add: Number(n)}));
  });
  eat(/([+-]\d+) to any single (?:Primary )?skill from (?:your|the Character's) Major\.?(?: Player's Choice\.?)?/i, (all, n) => {
    say(gain(choose((ctx.assign && ctx.assign.skills || ["Research"]).filter(Boolean), "Choose an Assignment skill"), {add: Number(n)}));
  });
  eat(/([+-]\d+) to one Assignment Primary Skill of choice/i, (all, n) => { say(ctx.assign && ctx.assign.adv && gain(ctx.assign.adv[0], {add: Number(n)})); });
  eat(/([+-]\d+) to assigned FT skill or Recon/i, (all, n) => { say(gain("Recon", {add: Number(n)})); });
  eat(/([+-]\d+) Corporate Credibility and Resource/i, (all, n) => { say(gain("Credibility", {add: Number(n)})); say(gain("Resource", {add: Number(n)})); });
  eat(/([+-]\d+) to Social rolls when[^.]*/i, () => note(original));
  eat(/Roll (?:once )?on the (Setbacks|Allies)[^.]*?Table/i, (all, which) => {
    if ( !ctx.lifeEvent ) return false;
    ctx.lifeEvent(which).forEach(say);
  });
  eat(/ended your enrollment on the spot[^.]*\.[^.]*\./i, () => { ctx.expelled = true; ctx.adv = false; say("Enrollment ended"); });
  eat(/Lose (?:1|one) Homestead Allotment/i, () => {
    const i = (ch.assets ?? []).findIndex(x => /Homestead/.test(x.n));
    if ( i >= 0 ) { ch.assets.splice(i, 1); say("Lost Homestead Allotment"); }
  });

  // Credits: "+1D10x100cr", "Lose 200cr", "You owe 500cr".
  eat(/(?<!worth )(?<!up to )(Lose |Fined |You owe[^.\d]{0,40}?|Pay )?([+-])?\s?(?<![\dx])(\d+D\d+\s?x\s?[\d,]+|\d+D\d+(?= ?x? ?credits)|\d[\d,]*)\s?(?:cr\b|in credits|credits)([^.,;+]*)/ig, (all, loss, sign, amount, tail) => {
    // Pay that comes every term or year is a note for the player, not a sum to add now.
    if ( /per (?:term|year|game|month)|while worked|once per|each (?:term|year)|a year/i.test(tail)
      || (/paying|pays|annual|worth more|in total/i.test(original.slice(0, original.indexOf(all) + all.length)) && !loss) ) {
      note(original);
      return " ";
    }
    const value = Math.round(roll(amount.replace(/\s/g, "")) * (ctx.pay && !loss && sign !== "-" && ctx.payOn ? ctx.pay : 1));
    if ( /in debt|debt/i.test(tail) || /owe/i.test(loss || "") ) {
      ch.debt += value;
      say(`Debt +${pad(value)}cr`);
    } else if ( loss || sign === "-" ) {
      const paid = Math.min(value, ch.cash);
      ch.cash -= paid;
      if ( value > paid ) ch.debt += value - paid;
      say(`Lost ${pad(value)}cr${value > paid ? ` (${pad(value - paid)}cr of it owed)` : ""}`);
    } else {
      ch.cash += value;
      say(`+${pad(value)}cr`);
    }
  });

  // Injuries, addictions, Conditions.
  eat(/Roll (once|twice) on the Injur(?:y|ies) Tables?(?: to determine[^.]*| for specifics[^.]*)?(?: \(([+-]\d+) on (?:the|each) Severity roll\))?/ig, (all, times, mod) => {
    for ( let i = 0; i < (times === "twice" ? 2 : 1); i++ ) say(injury(ch, "", (Number(mod) || 0) + (ctx.sevMod || 0), ctx));
  });
  eat(/Take an? (\w+)(?: Force)? Injury(?: \(([+-]\d+) on (?:the|each) Severity roll\))?/ig, (all, type, mod) => {
    say(injury(ch, type, (Number(mod) || 0) + (ctx.sevMod || 0), ctx));
  });
  eat(/Purple Heart[^.]*/i, () => {
    ch.awards ??= [];
    if ( !ch.awards.includes("Purple Heart") || ctx.war ) ch.awards.push("Purple Heart");
  });
  eat(/Roll (?:once )?on the Random Addictions? Table/i, () => say(addiction(ch, ctx)));
  eat(/Roll (?:once )?on the (?:Random )?Conditions? Table/i, () => say(condition(ch, ctx)));
  eat(/Gain a Condition(?: \((\w+) form\))?/i, (all, form) => say(condition(ch, ctx, form || "Minor")));

  // People: "Gain one Ally: a relative in government", "Gain one Corporate Contact".
  t = t.replace(/one ([\w ]+?) (Ally|Contact) or one ([\w ]+?) (Ally|Contact)/i, (all, x, k, y, l) => choose([`one ${x} ${k}`, `one ${y} ${l}`], "Choose one"));
  if ( !/haven't gained|no enemy/i.test(t) ) {
    eat(/(?:Gain |gained |You have |, and |and )?\b(at least \d|\d+D\d+|\d|one|two|three|a|an)\s+((?:[A-Za-z&/'-]+ ){0,5}?)(Ally|Allies|Contacts?|Enemy|Enemies|enemy)\b((?: \([^)]*\))?(?:,? (?:of|among|in|from|outside|at)\b[^.,;]*|: [^.;]*|, (?:who|a |an |someone)[^.;]*)?)/g, (all, n, type, plural, tail) => {
      if ( /^(your|the|this)\b/i.test(type) ) return false;
      const count = Math.min(6, countOf(n, d));
      const kind = /^all/i.test(plural) ? "Ally" : /^con/i.test(plural) ? "Contact" : "Enemy";
      type = type.trim().replace(/^of /, "");
      const either = /^(.*) or (.*)$/.exec(type);
      if ( either && count === 1 ) type = choose([either[1], either[2]], "Choose a kind");
      if ( /higher ranking/i.test(type) ) {
        type = ctx.career ? ctx.career.name : "";
        tail = " of higher Rank";
      }
      for ( let i = 0; i < count; i++ ) ch.people.push({kind, type: type || "", note: tail.replace(/^[\s,:(]+|\)$/g, "").trim(), from: src || ""});
      const plurals = {Ally: "Allies", Contact: "Contacts", Enemy: "Enemies"};
      say(`${count > 1 ? `${count} ` : ""}${type ? `${type} ` : ""}${count > 1 ? plurals[kind] : kind}`);
    });
  }

  // Attributes: "Lose 1D10 STR", "-2D10 Empathy", "+5 Intellect or +5 Recall", "Empathy: -2D10".
  const change = (name, value) => {
    const was = ch.attr[name];
    ch.attr[name] = Math.max(1, was + value);
    say(`${name} ${was} to ${ch.attr[name]}`);
  };
  eat(/(?:Permanently )?lose (\d+D\d+) (?:to )?([A-Z]{3,9})\b/ig, (all, n, name) => {
    const attribute = ATTRIBUTE_BY_KEY[nameKey(name)];
    if ( !attribute ) return false;
    change(attribute, -roll(n));
  });
  eat(new RegExp(`${AMOUNT} (?:to )?(?:your )?${ATTRIBUTE_NAME} or ${AMOUNT} (?:to )?${ATTRIBUTE_NAME}(?: \\([^)]*\\))?`, "ig"), (all, a, x, b, y) => {
    const [amount, name] = choose([[a, x], [b, y]], "Choose an Attribute", o => `${o[0]} ${o[1]}`);
    change(ATTRIBUTE_BY_KEY[nameKey(name)], roll(amount));
  });
  // The app builds this one from the list above with its last four characters cut off, which leaves "So" for "Soc".
  eat(new RegExp(`(${ATTRIBUTE_NAME.slice(1, -4)}|Empathy): ${AMOUNT}`, "ig"), (all, name, n) => {
    const attribute = ATTRIBUTE_BY_KEY[nameKey(name)];
    if ( !attribute ) return false;
    change(attribute, roll(n));
  });
  eat(new RegExp(`${AMOUNT} (?:points? )?(?:to |of )?(?:your )?${ATTRIBUTE_NAME}(?! (?:rolls|checks|training))`, "ig"), (all, n, name) => {
    change(ATTRIBUTE_BY_KEY[nameKey(name)], roll(n));
  });
  eat(/General Education is raised to a minimum of (\d+)%?/i, (all, n) => {
    ch.attr["General Education"] = Math.max(Number(n), ch.attr["General Education"]);
    say(`General Education at least ${n}`);
  });

  // Skills.
  const assignmentSkills = ctx.assign && ctx.assign.skills ? ctx.assign.skills.filter(Boolean) : [];
  const primary = ctx.assign && ctx.assign.adv ? ctx.assign.adv[0] : assignmentSkills[0];
  eat(/([+-]\d+D\d+|[+-]\d+) to (?:any |an? )?(one|two|three|single|other)?\s*(?:skills? (?:on|from) (?:your|the) |of your )?(?:your )?Assignment'?s?(?: Skill)?(?: Tables?)?(?: skills?)?(?: of (?:your )?choice)?(?!'?s? Primary)(?! ?Primary)/ig, (all, v, n) => {
    for ( let i = 0; i < countOf(n === "single" || n === "other" ? "one" : n, d); i++ ) say(gain(choose(assignmentSkills.length ? assignmentSkills : ["Credibility"], "Choose an Assignment skill"), {add: roll(v)}));
  });
  eat(/([+-]\d+D\d+|[+-]\d+) (?:to )?(?:your )?Assignment'?s Primary skill(?: group)?/ig, (all, v) => { say(primary && gain(primary, {add: roll(v)})); });
  eat(/([+-]\d+D\d+|[+-]\d+) to (?:any|one)(?: one| (two|three))? skills? that takes? its Attribute DM from Intellect/i, (all, v) => {
    const list = ch.skills.filter(x => x.a === "Intellect");
    say(gain(list.length ? choose(list, "Choose a skill", x => x.n).n : "Research", {add: Number(v)}));
  });
  eat(/([+-]\d+D\d+|[+-]\d+) to (?:any |one )?(one|two|three)?\s*(?:other )?skills?(?: from the character's Major\.?(?: Player's Choice)?| of (?:your|player's) choice)?/ig, (all, v, n) => {
    for ( let i = 0; i < countOf(n, d); i++ ) say(gain(choose(assignmentSkills.length ? assignmentSkills : ["Research"], "Choose an Assignment skill"), {add: roll(v)}));
  });
  const skillNames = name => {
    const trimmed = name.trim();
    if ( skillOf(trimmed) ) return {list: [trimmed], either: false};
    const list = trimmed.split(/,\s*(?:or |and )?|\s+or\s+|\s+and\s+|\s+& (?=Log|Res)/).map(x => x.trim()).filter(Boolean);
    return list.length && list.every(x => skillOf(x)) ? {list, either: /\bor\b/.test(trimmed)} : null;
  };
  // "+10 to Credibility", "+1D6 to Streetwise or Charm": add to a skill the character has, or start it.
  eat(/([+-]\d+D\d+|[+-]\d+|(?<![\dD+x-])\d+D\d+)%? (?:DM )?(?:to )?(?:your |one |assigned )?((?:\[Survival\]|[A-Z](?:[\w'\/&-]|\.(?=\w))*(?:: [A-Z]\w+)?)(?:(?:,? (?:or|and|&|of|to|in)(?: any)? |, | |\/ ?|: )(?:\[Survival\]|[A-Z(](?:[\w'()\/&-]|\.(?=\w))*))*(?: \((?:your|select)[^)]*\))?)( skills?)?([^.;,]*)/g, (all, amount, name, suffix, tail) => {
    let found = skillNames(name);
    if ( !found ) {
      // Drop words from the end until what is left is a skill; the dropped words are what the bonus is for.
      const words = name.split(" ");
      while ( words.length > 1 && !found ) {
        tail = ` ${words.pop()}${tail}`;
        found = skillNames(words.join(" ").replace(/,$/, ""));
      }
    }
    if ( !found ) return false;
    // A bonus only for a situation is a note, not a gain.
    if ( SITUATION.test(tail) || /^ \((?:when|if|\+)/.test(tail) ) { note(original); return " "; }
    for ( const skill of found.either ? [choose(found.list, "Choose a skill")] : found.list ) {
      const local = /Local Expert/.test(skill) && !/\(/.test(skill);
      say(gain(skill, {add: roll(amount), focus: local ? ctx.home : undefined}));
    }
  });
  eat(/(?:Gain|You (?:gain|may add)|\badd)\s+(?:one )?((?:\[Survival\]|[A-Z][\w'\/&-]*)(?: (?:\/|&|of|to|or|\[?[A-Z(][\w'()\/&-]*))*)( Skills?(?: of your choice)?| training)?(?: at (\d+)%)?(?:,? or \+(\d+) if you already have it)?/g, (all, name, suffix, first, add) => {
    const found = skillNames(name.replace(/ (Skill|Training)$/, ""));
    if ( !found ) return false;
    for ( const skill of found.either ? [choose(found.list, "Choose a skill")] : found.list ) {
      const local = /Local Expert/.test(skill);
      say(gain(skill, {first: Number(first) || 25, add: Number(add) || 10, focus: local ? ctx.home : undefined}));
    }
  });
  eat(/If you already have (?:it|this skill|the skill)[^.]*\.?/ig, () => {});
  eat(/(?:Gain )?(?:one|an?) Combat Skill of your choice[^.]*/i, () => { say(gain(choose(COMBAT_SKILLS, "Choose a Combat Skill"))); });
  eat(/Gain A Player Defined (Domestic|Relevant) Skill[^.]*/i, (all, which) => {
    say(gain(choose(ctx.skills.filter(s => which === "Domestic" ? s.c === "Domestic" : /Art|Academic|Domestic/.test(s.c)), "Choose a skill", s => s.n).n, {add: 5}));
  });
  eat(/(?:(one|two|1|2) )?(?:additional |free |extra )?rolls? on (?:the |your )?([A-Z][^.,;]*?) Tables?/ig, (all, n, which) => {
    if ( /Personal Effects/i.test(which) ) {
      for ( let i = 0; i < countOf(n, d); i++ ) {
        let item = ctx.life["roll|item"][0].r[d(100, "Personal Effects", {table: ctx.life["roll|item"][0].r.map((x, i) => [i + 1, i + 1, x[1]])}) - 1][1];
        if ( /^A pair of earbuds/i.test(item) ) item = rollEarbuds(d);
        (ch.items ??= []).push({
          id: newId(), name: item.replace(/\.$/, ""), qty: 1, q: "Standard",
          c: /New/.test(original) ? "New" : /Pristine/.test(original) ? "Pristine" : "Used", mass: 0, price: 0, d: "Personal effect.", mech: ""
        });
        say(item);
      }
      return " ";
    }
    const where = /life skills?/i.test(which) ? ctx.lifeSkills : ctx.career && (ctx.career.assign.concat(ctx.career.personal).find(x => nameKey(which).includes(nameKey(x.name).split(" ")[0])) || {});
    const rows = /life skills?/i.test(which) ? where : where && (where.skills || where.rows);
    if ( !rows || !rows.length ) return false;
    for ( let i = 0; i < countOf(n, d); i++ ) say(gain(choose(rows.filter(Boolean), `Choose a skill from the ${which} table`)));
  });

  // Things worth recording.
  eat(/Lose (?:1|one) ([A-Z][a-z]+)[^.]*\.(?: If you[^.]*\.)*/g, (all, what) => {
    const owned = (ch.assets ?? []).filter(x => x.n.includes(what));
    const lost = owned.find(y => /Major/.test(y.n)) || owned.find(y => /Regular/.test(y.n)) || owned[0];
    if ( lost ) { ch.assets.splice(ch.assets.indexOf(lost), 1); say(`Lost ${lost.n}`); } else say(`No ${what} to lose`);
  });
  eat(/(?:Gain |\+|, and |and )(at least \d|\d|one|two|three|an?)\s+((?:Minor |Major |Regular )?[A-Z][\w']*(?:[ -](?:of |the )?[A-Z][\w']*)*(?: \((?:Minor|Standard|Major|Full|Associate|Reliable|Regular)\))?)/g, (all, n, what) => {
    if ( /^(Rank|DM|On|If)\b/.test(what) || (!/^Gain|^\+/.test(all) && !/\bGain\b/.test(original.slice(0, original.indexOf(all.trim())).split(". ").pop())) ) return false;
    what = what.replace(/^(Minor|Major|Regular) (.*)$/, "$2 ($1)");
    const count = countOf(n, d);
    const gear = ctx.gear ??= createGear({weapons: ctx.weapons ?? [], armor: ctx.armor ?? [], items: ctx.items ?? [], cards: ctx.cards ?? []}, d);
    for ( let i = 0; i < count; i++ ) addAsset(ch, gear, what.replace(/s$/, count > 1 ? "" : "s"), src);
    say(`${count > 1 ? `${count} ` : ""}${what}`);
  });

  // Whatever still looks like an instruction is left for the player.
  const rest = t.replace(/\s+/g, " ").trim();
  if ( /(?<!\d)[+-]\d|\d+D\d+|\b(?:Gain|Lose|Roll|roll|Choose|Select)\b/.test(rest) && !/^N\/A/.test(rest) ) {
    ch.todo.push({from: src || "", text: original});
    say(`To resolve by hand: ${original}`);
  }
  return out;
}
