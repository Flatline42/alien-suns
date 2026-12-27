/**
 * What a line of a table result does to a character: "-1D10 Fame.", "+1D10x100cr.", "Gain one Ally: a relative in
 * government.", "Gain Language (select)." The pages write these in plain English, so the lines are read with
 * patterns. Pure functions, no Foundry globals. Compared with the web companion app in tests/effects.oracle.test.mjs.
 *
 * Only some kinds of line are understood so far: Stress, Fame and Heat, credits, people (Contacts, Allies, Enemies)
 * and gaining skills. Anything else that still has numbers or an instruction in it is put on the character's `todo`
 * list for the player to do by hand, which is also what the app does with lines it cannot read.
 */
import {nameKey, normalize} from "./skill-names.mjs";
import {ATTRIBUTE_ORDER, gainSkill} from "./chargen.mjs";

/**
 * Roll an amount written the way the pages write it: "2D10", "1D6+2", "3", "1D10x100".
 * @returns {number}
 */
export function rollText(text, d) {
  const clean = normalize(String(text)).replace(/,/g, "");
  const m = /^([+-]?)\s*(?:(\d+)\s*[dD]\s*(\d+))?\s*(?:([+-]?)\s*(\d+))?\s*(?:x\s*(\d+))?/.exec(clean);
  if ( !m ) return 0;
  let value = 0;
  if ( m[2] ) for ( let i = 0; i < Number(m[2]); i++ ) value += d(Number(m[3]));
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

/**
 * Kinds of line the app understands that are not read here yet: choices and sub-rolls, prison, advancement and rank,
 * injuries, Conditions, Addictions, assets, items and the like. A line with any of them is left to the player.
 */
const NOT_READ_YET = new RegExp([
  "Choose one:", "Roll 1D10", "Incarceration", "Advancement", "Promoted", "Demoted", "Stroke of Luck", "Merits?\\b", "Demerits?\\b",
  "Sentence", "\\bRecord\\b", "Complicity", "Findings?", "Injur(?:y|ies)", "Addictions?", "Conditions?\\b", "Assignment",
  "Getting Out", "Sponsors?", "Homestead", "most valuable item", "Tier cr", "worth ", "usable once", "Recruitment roll",
  "Permanently", "Purple Heart", "Roll (?:once |twice )?on the", "rolls? on (?:the |your )?[A-Z]",
  "Combat Skill", "Player Defined", "Lose (?:1|one) ", "Authority", "Life Skills?", "Network", "Day Work",
  "Advanced Education", "Ship Ops", "Primary", "Corporate Credibility", "Major\\b", "Findings", "to any", "to one",
  "Social rolls", "\\(Step 6\\)"
].join("|"), "i");

/** Attribute names as the pages write them, by their key: "strength", "str", "looks", "education". */
const ATTRIBUTE_BY_KEY = Object.fromEntries(ATTRIBUTE_ORDER.map(a => [nameKey(a), a]));
Object.assign(ATTRIBUTE_BY_KEY, {
  str: "Strength", sta: "Stamina", agil: "Agility", dex: "Dexterity", soc: "Social Background", looks: "Physical Looks",
  education: "General Education", int: "Intellect", conv: "Conviction"
});
const ATTRIBUTE_NAME = "(Strength|Stamina|Dexterity|Agility|Intellect|Recall|General Education|Intuition|Conviction|Empathy|Risk Profile|Composure|Physical Looks|Looks|Social Background|STR|STA|AGIL|DEX|Soc)\\b";
const AMOUNT = "([+-]?\\s?\\d+D\\d+|[+-]\\s?\\d+)";

/** "2 rolls on the Personal Effects and Items Table": things the character happens to own. */
const PERSONAL_EFFECTS = /(?:(one|two|1|2) )?(?:additional |free |extra )?rolls? on (?:the |your )?(Personal Effects[^.,;]*?) Tables?/ig;
let itemCount = 0;

const pad = n => n.toLocaleString("en-US");

/**
 * Do what a line says to the character, and say what happened.
 * @param {object} character  A character in the app's shape.
 * @param {string} text       One line of a result.
 * @param {object} ctx        `{d, choose, resolve}` as from `context()` in chargen.mjs.
 * @param {string} [source]   Where it came from, kept with the people it adds ("Family").
 * @returns {string[]}  What happened, as lines for the history.
 */
export function applyEffect(character, text, ctx, source = "") {
  const out = [];
  const say = line => { if ( line ) out.push(line); };
  const original = normalize(text).replace(/^\u2022\s*/, "");
  // Goods the character owns: "Trade Stock worth 1D10x500cr" becomes an item with a price, and that is all the line does.
  const worth = /worth (?:up to )?(\d+D\d+x[\d,]+) ?cr/i.exec(original);
  if ( worth && !/Lose/.test(original) ) {
    const value = rollText(worth[1], ctx.d);
    character.items.push({
      id: `effect${++itemCount}`, name: original.split(/ worth|,|\. /)[0].replace(/^(?:A|An|You find that your childhood) /, ""),
      qty: 1, q: "Standard", c: "Used", mass: 0, price: value, d: original, mech: ""
    });
    return [`Goods worth ${pad(value)}cr`];
  }
  if ( NOT_READ_YET.test(original.replace(PERSONAL_EFFECTS, "")) ) {
    (character.todo ??= []).push({from: source, text: original});
    return [`To resolve by hand: ${original}`];
  }
  // Each pattern removes what it has dealt with, so what is left over can be seen at the end.
  let rest = original.replace(/\bGain (?=[+-]\d)/g, "")
    // Odds and ends of wording on the pages.
    .replace(/Social Standing/g, "Social Background")
    .replace(/Local Expert \((?:your|the) [^)]*?(colony|settlement|territory)[^)]*\)/gi, "Local Expert ($1)")
    .replace(/Take a Cut \/ Slash/g, "Take a Cut").replace(/\[Survival\] Skill of your choice/gi, "[Survival]").replace(/ \(if any\)/, ".");
  const eat = (pattern, handle) => { rest = rest.replace(pattern, (...args) => (handle(...args) === false ? args[0] : " ")); };

  // Stress: "+1D4 Stress" or "Reduces Stress by 1D10". Stress that comes and goes during play is only a note.
  eat(/Reduces? Stress by up to[^.]*|[+-]?\d+D\d+ Stress (?:each|per|for)[^.]*|Reduces? Stress by -?\d+D\d+ when[^.]*/ig, () => {});
  eat(/Reduces? (?:your )?Stress by -?(\d+D\d+|\d+)/ig, (all, amount) => {
    const was = character.stress;
    if ( !was ) return say("No Stress to remove");
    character.stress = Math.max(0, was - rollText(amount, ctx.d));
    say(`Stress ${was} to ${character.stress}`);
  });
  eat(/([+-]?)\s?(\d+D\d+|\d+) Stress(?: \(([^)]*)\))?/ig, (all, sign, amount, why) => {
    const value = rollText(amount, ctx.d), was = character.stress;
    if ( sign === "-" ) character.stress = Math.max(0, was - value);
    else character.stress = Math.min(100, was + value);
    say(`Stress ${sign === "-" ? "-" : "+"}${value}${why ? ` (${why})` : ""}`);
  });

  // Fame and Heat: "-1D10 Fame". Heat cannot go below zero.
  eat(/([+-]?)\s?(\d+D\d+|\d+) (?:to |in )?(Fame|Heat)(?: in [^.,)]*(?:, permanent)?)?/ig, (all, sign, amount, which) => {
    const key = which.toLowerCase();
    const value = rollText(amount, ctx.d) * (sign === "-" ? -1 : 1);
    character[key] = key === "heat" ? Math.max(0, character[key] + value) : character[key] + value;
    say(`${which[0].toUpperCase()}${which.slice(1).toLowerCase()} ${value >= 0 ? "+" : ""}${value}`);
  });

  // Credits: "+1D10x100cr", "Lose 200cr", "You owe 500cr".
  eat(/(?<!worth )(?<!up to )(Lose |Fined |You owe[^.\d]{0,40}?|Pay )?([+-])?\s?(?<![\dx])(\d+D\d+\s?x\s?[\d,]+|\d+D\d+(?= ?x? ?credits)|\d[\d,]*)\s?(?:cr\b|in credits|credits)([^.,;+]*)/ig, (all, loss, sign, amount, tail) => {
    // Pay that comes every term or year is a note for the player, not a sum to add now.
    if ( /per (?:term|year|game|month)|while worked|once per|each (?:term|year)|a year/i.test(tail) ) return " ";
    const value = Math.round(rollText(amount.replace(/\s/g, ""), ctx.d));
    if ( /debt/i.test(tail) || /owe/i.test(loss || "") ) {
      character.debt = (character.debt || 0) + value;
      say(`Debt +${pad(value)}cr`);
    } else if ( loss || sign === "-" ) {
      const paid = Math.min(value, character.cash || 0);
      character.cash = (character.cash || 0) - paid;
      if ( value > paid ) character.debt = (character.debt || 0) + value - paid;
      say(`Lost ${pad(value)}cr${value > paid ? ` (${pad(value - paid)}cr of it owed)` : ""}`);
    } else {
      character.cash = (character.cash || 0) + value;
      say(`+${pad(value)}cr`);
    }
  });

  // People: "Gain one Ally: a relative in government", "Gain one Corporate Contact".
  if ( !/haven't gained|no enemy/i.test(rest) ) {
    eat(/(?:Gain |gained |You have |, and |and )?\b(at least \d|\d+D\d+|\d|one|two|three|a|an)\s+((?:[A-Za-z&/'-]+ ){0,5}?)(Ally|Allies|Contacts?|Enemy|Enemies|enemy)\b((?: \([^)]*\))?(?:,? (?:of|among|in|from|outside|at)\b[^.,;]*|: [^.;]*|, (?:who|a |an |someone)[^.;]*)?)/g, (all, n, type, plural, tail) => {
      if ( /^(your|the|this)\b/i.test(type) ) return false;
      const count = Math.min(6, countOf(n, ctx.d));
      const kind = /^all/i.test(plural) ? "Ally" : /^con/i.test(plural) ? "Contact" : "Enemy";
      type = type.trim().replace(/^of /, "");
      const either = /^(.*) or (.*)$/.exec(type);
      if ( either && count === 1 ) type = ctx.choose([either[1], either[2]], "Choose");
      for ( let i = 0; i < count; i++ ) {
        character.people.push({kind, type, note: tail.replace(/^[\s,:(]+|\)$/g, "").trim(), from: source});
      }
      const names = {Ally: "Allies", Contact: "Contacts", Enemy: "Enemies"};
      say(`${count > 1 ? `${count} ` : ""}${type ? `${type} ` : ""}${count > 1 ? names[kind] : kind}`);
    });
  }

  // Attributes: "Lose 1D10 STR", "-2D10 Empathy", "+5 Intellect or +5 Recall", "Empathy: -2D10".
  const change = (name, value) => {
    const was = character.attr[name];
    character.attr[name] = Math.max(1, was + value);
    say(`${name} ${was} to ${character.attr[name]}`);
  };
  eat(/(?:Permanently )?lose (\d+D\d+) (?:to )?([A-Z]{3,9})\b/ig, (all, amount, name) => {
    const attribute = ATTRIBUTE_BY_KEY[nameKey(name)];
    if ( !attribute ) return false;
    change(attribute, -rollText(amount, ctx.d));
  });
  eat(new RegExp(`${AMOUNT} (?:to )?(?:your )?${ATTRIBUTE_NAME} or ${AMOUNT} (?:to )?${ATTRIBUTE_NAME}(?: \\([^)]*\\))?`, "ig"), (all, a, x, b, y) => {
    const [amount, name] = ctx.choose([[a, x], [b, y]], "Choose an attribute");
    change(ATTRIBUTE_BY_KEY[nameKey(name)], rollText(amount, ctx.d));
  });
  // The app builds this one from the list above with its last four characters cut off, which leaves "So" for "Soc".
  eat(new RegExp(`(${ATTRIBUTE_NAME.slice(1, -4)}|Empathy): ${AMOUNT}`, "ig"), (all, name, amount) => {
    const attribute = ATTRIBUTE_BY_KEY[nameKey(name)];
    if ( !attribute ) return false;
    change(attribute, rollText(amount, ctx.d));
  });
  eat(new RegExp(`${AMOUNT} (?:points? )?(?:to |of )?(?:your )?${ATTRIBUTE_NAME}(?! (?:rolls|checks|training))`, "ig"), (all, amount, name) => {
    change(ATTRIBUTE_BY_KEY[nameKey(name)], rollText(amount, ctx.d));
  });
  eat(/General Education is raised to a minimum of (\d+)%?/i, (all, n) => {
    character.attr["General Education"] = Math.max(Number(n), character.attr["General Education"]);
    say(`General Education at least ${n}`);
  });

  // Skills: "Gain Language (select)", "Gain Scavenging at 25%, or +5 if you already have it".
  const skillNames = name => {
    const trimmed = name.trim();
    if ( ctx.resolve(trimmed) ) return {list: [trimmed], either: false};
    const list = trimmed.split(/,\s*(?:or |and )?|\s+or\s+|\s+and\s+|\s+& (?=Log|Res)/).map(x => x.trim()).filter(Boolean);
    return list.length && list.every(x => ctx.resolve(x)) ? {list, either: /\bor\b/.test(trimmed)} : null;
  };
  // "+10 to Credibility", "+1D6 to Streetwise or Charm": add to a skill the character has, or start it.
  const SITUATION = /^\s*(?:rolls?|checks?)?\s*(?:when|while|with(?!in\s*$)|within|among|in the dark|if|made|against|per |for |on (?:your|a|any)|\((?!your|select|class|home|colonial|ground))/i;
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
    if ( SITUATION.test(tail) || /^ \((?:when|if|\+)/.test(tail) ) return " ";
    for ( const skill of found.either ? [ctx.choose(found.list, "Choose a skill")] : found.list ) {
      const local = /Local Expert/.test(skill) && !/\(/.test(skill);
      say(gainSkill(character, skill, ctx, {add: rollText(amount, ctx.d), focus: local ? (ctx.home ?? "home settlement") : undefined}));
    }
  });
  eat(/(?:Gain|You (?:gain|may add)|\badd)\s+(?:one )?((?:\[Survival\]|[A-Z][\w'\/&-]*)(?: (?:\/|&|of|to|or|\[?[A-Z(][\w'()\/&-]*))*)( Skills?(?: of your choice)?| training)?(?: at (\d+)%)?(?:,? or \+(\d+) if you already have it)?/g, (all, name, suffix, first, add) => {
    const found = skillNames(name.replace(/ (Skill|Training)$/, ""));
    if ( !found ) return false;
    for ( const skill of found.either ? [ctx.choose(found.list, "Choose a skill")] : found.list ) {
      say(gainSkill(character, skill, ctx, {first: Number(first) || 25, add: Number(add) || 10}));
    }
  });
  eat(/If you already have (?:it|this skill|the skill)[^.]*\.?/ig, () => {});

  // Rolls on the Personal Effects table: a small item each, in the condition the line names.
  eat(PERSONAL_EFFECTS, (all, n) => {
    for ( let i = 0; i < countOf(n, ctx.d); i++ ) {
      const item = ctx.life["roll|item"][0].r[ctx.d(100) - 1][1];
      character.items.push({
        id: `effect${++itemCount}`, name: item.replace(/\.$/, ""), qty: 1, q: "Standard",
        c: /New/.test(original) ? "New" : /Pristine/.test(original) ? "Pristine" : "Used", mass: 0, price: 0, d: "Personal effect.", mech: ""
      });
      say(item);
    }
  });

  // Whatever still looks like an instruction is left for the player.
  const left = rest.replace(/\s+/g, " ").trim();
  if ( /(?<!\d)[+-]\d|\d+D\d+|\b(?:Gain|Lose|Roll|roll|Choose|Select)\b/.test(left) && !/^N\/A/.test(left) ) {
    (character.todo ??= []).push({from: source, text: original});
    say(`To resolve by hand: ${original}`);
  }
  return out;
}
