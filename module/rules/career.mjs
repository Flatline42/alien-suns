/**
 * Entering a career: the Recruitment roll, the Assignment, the starting Rank, and what a new recruit gets for free
 * (automatic skills, hardening to stress, the career's Talent). A port of the app's `Gen.enter`, with no Foundry
 * globals and dice handed in, so tests/career.oracle.test.mjs can run it side by side with the app.
 *
 * A character is in the app's file shape. Entering writes `character.career` (the career being served), adds a
 * history entry, and returns whether the character was accepted.
 *
 * Gear handed out at the start is made by starting-gear.mjs, the bonuses of the starting Rank by benefits.mjs. Lines the
 * effect reader cannot read yet go to the character's `todo` list. The terms, advancement, aging and mustering out come
 * after this.
 */
import {attributeDM} from "../rolls/engine.mjs";
import {gainSkill} from "./chargen.mjs";
import {applyEffect} from "./effects.mjs";
import {createGear} from "./starting-gear.mjs";
import {rankBonus} from "./benefits.mjs";
import {forcedQuality, issueQuality, reissue, standing} from "./issue.mjs";
import {nameKey} from "./skill-names.mjs";
import {lifeEvent} from "./life-events.mjs";

/** Careers whose recruits are adults at 18 at the youngest. */
export const MILITARY = ["intelligence", "marines", "navy", "peacekeepers", "recon"];

/** The Talent table (data/reference/talents.json) key for each career. */
export const TALENT_KEYS = {
  academics: "ACADEMICS", belters: "BELTERS", intelligence: "COALITION INTELLIGENCE", marines: "COALITION MARINES",
  navy: "COALITION NAVY", peacekeepers: "COALITION PEACEKEEPERS", recon: "COALITION RECON", colonials: "COLONIALS",
  corporate: "CORPORATE", criminals: "CRIMINALS & CARTELS", enforcement: "ENFORCEMENT", entertainment: "ENTERTAINMENT",
  expeditionists: "EXPEDITIONISTS", government: "GOVERNMENT", incarceration: "INCARCERATION", medical: "MEDICAL FIELD",
  planetary: "PLANETARY DEFENSE", service: "SERVICE INDUSTRIES", smugglers: "SMUGGLERS, TRAFFICKERS & PIRATES",
  spacers: "SPACERS", streets: "THE STREETS", university: "UNIVERSITY"
};

const SENSES = ["Optical", "Auditory", "Smell/Taste", "Tactile"];

/** An attribute's value; Awareness is the average of the senses. */
export const attr = (ch, name) => name === "Awareness"
  ? Math.round(SENSES.reduce((t, a) => t + (Number(ch.attr[a]) || 0), 0) / 4)
  : Number(ch.attr[name]) || 0;
export const dm = (ch, name) => attributeDM(attr(ch, name));

/** Whether the character has a degree (a Bachelor's or better). */
export const college = ch => (ch.degree || 0) >= 2;
const militaryBefore = ch => ch.careers.filter(c => MILITARY.includes(c.id));

/** The row of a table whose range holds the roll, or the last row. Rows are `{lo, hi}`. */
const rowFor = (rows, roll) => rows.find(r => roll >= r.lo && roll <= r.hi) ?? rows.at(-1);

/**
 * The rolls Recruitment asks for: for each, the attribute rolled, and the Target Number (the attribute, its DM and the
 * career's own DM). Empty when the career takes anyone.
 * @param {object} career  The career's data (data/careers/<id>.json).
 * @param {object} o       `{sub, assign, track}`: the chosen type, Assignment and track.
 */
export function recruitOdds(ch, career, o = {}) {
  const id = career.id, soc = ch.attr["Social Background"];
  const termsIn = other => ch.careers.filter(c => c.id === other).reduce((t, c) => t + c.terms, 0);
  let bonus = ch.recruitMod || 0;
  if ( id === "spacers" ) bonus += Math.min(20, 5 * (termsIn("navy") + termsIn("belters") + termsIn("colonials"))) + (college(ch) ? 10 : 0);
  if ( id === "colonials" && college(ch) ) bonus += 20;
  if ( id === "planetary" && termsIn("colonials") ) bonus += 10;
  if ( id === "smugglers" ) {
    bonus += (ch.belter || termsIn("belters") ? 10 : 0) + (ch.record === true ? 5 : 0)
      - (militaryBefore(ch).some(c => c.left !== "Unacceptable") ? 10 : 0);
  }
  if ( id === "expeditionists" ) bonus += Math.min(20, 5 * ((ch.degrees || 0) + termsIn("academics"))) + (ch.fame >= 10 ? 5 : 0);

  // Of the attributes a roll may use, the one with the best total.
  const best = list => list.reduce((m, a) => attr(ch, a) + dm(ch, a) > attr(ch, m) + dm(ch, m) ? a : m, list[0]);
  const make = (list, own) => {
    const a = best(list);
    return {a, tn: attr(ch, a) + dm(ch, a) + own + bonus, dm: own};
  };

  const options = career.recruit.options;
  if ( id === "intelligence" && !options.length ) return [make(["Intellect", "Conviction", "Composure"], -20)];
  if ( id === "belters" ) return ch.belter && !ch.careers.length ? [] : [make(["Composure", "Social Background"], -20)];
  if ( id === "streets" || id === "incarceration" ) return [];
  if ( id === "expeditionists" && soc >= 70 ) return [];
  const out = options.map(x => x.all ? x.all.map(y => make(y.a, y.dm)) : [make(x.a, x.dm + (x.sub && o.sub ? o.sub.dm || 0 : 0))]);
  if ( options.length && !options[0].a?.length && !options[0].all ) return [];
  if ( id === "navy" ) return college(ch) ? out[1] : o.track === "officer" ? out[0] : out[1] || out[0];
  if ( id === "government" || id === "medical" ) return o.track === "upper" && college(ch) ? out[1] : out[0];
  if ( id === "corporate" ) return [make(o.assign?.a?.length ? o.assign.a : ["General Education", "Social Background"], o.assign ? o.assign.dm : 0)];
  if ( id === "criminals" ) return [make(o.sub.a?.length ? o.sub.a : ["Risk Profile", "Stamina"], o.sub.dm || 0)];
  return out[0] ?? [];
}

/**
 * Choose an Assignment. `want` is the index the player named. Careers whose Assignments have ranges on a D10 roll for
 * one; the others (and the Streets, where some are closed to the poor) pick from what is open.
 */
export function chooseAssignment(ch, career, want, ctx) {
  const {d, choose} = ctx;
  if ( want != null && career.assign[want] ) return career.assign[want];
  let open = career.assign.filter(a => !(career.id === "streets"
    && (/Trustafarian/i.test(a.name) && ch.attr["Social Background"] < 70 || /Socialite/i.test(a.name) && ch.attr["Social Background"] < 80)));
  if ( career.id === "streets" ) open = open.filter(a => a.lo && a.lo <= 10);
  const ranged = open.filter(a => a.lo && a.lo <= 10);
  return ranged.length === career.assign.length ? rowFor(ranged, d(10, "Your Assignment", {table: ranged.map(a => [a.lo, Math.min(a.hi, 99), a.name])})) : choose(open, `${career.name}: choose an Assignment`, x => x.name);
}

/** Mark the character hardened to a kind of stress, once. */
export function harden(ch, trigger) {
  const name = trigger.replace(/[.:]$/, "");
  if ( !ch.hardened.includes(name) ) ch.hardened.push(name);
}

/** The career's Talent: a new one at 25% with its Industry Perk, or +10% to one the character already has. */
export function giveTalent(ch, key, careerId, line, ctx) {
  const talent = ctx.talents[key];
  if ( !talent ) return;
  const has = ch.talents.find(t => t.n === talent.n);
  if ( has ) {
    has.v = Math.min(100, has.v + 10);
    line.push(`Talent: ${has.n} ${has.v}%`);
    return;
  }
  const options = talent.a.length ? talent.a : ["Empathy"];
  const made = {
    n: talent.n, career: careerId, v: 25, a: options.reduce((b, a) => attr(ch, a) > attr(ch, b) ? a : b, options[0]),
    perk: 1, pn: talent.p, key
  };
  if ( key === "BELTERS NATIVE" ) made.life = 1;
  ch.talents.push(made);
  line.push(`Talent: ${made.n} 25%, Industry Perk: ${talent.p}`);
}

/**
 * One line of a career's starting list: a skill, or a sum of credits, or gear.
 * @param {boolean} auto  The line is one of the career's automatic skills, so a skill name is always a skill.
 * Issued gear is the character's to keep. (The app marks it and hands it back when the character musters out. That was
 * a bug in the app, so it is not ported.)
 * @param {object} kit    `{gear, quality}`: the gear maker and the Quality and Condition the career issues.
 */
function startLine(ch, ctx, text, auto, S, line, kit) {
  const x = text.trim();
  if ( !x || /^(Literacy|Mathematics|Science(: Academic)?|Dress & Style)$/i.test(x) ) {
    if ( S.id === "academics" && /Science/.test(x) ) {
      const science = ch.skills.find(s => s.n === "Science");
      if ( science ) science.v = Math.max(50, science.v);
    }
    return;
  }
  if ( /^One other skill|^Assault Infantry are|^Any career|^AUTOMATIC|^Your Day Work|^\+?1D10 Fame/i.test(x) ) {
    if ( /Fame/.test(x) ) line.push(...applyEffect(ch, "+1D10 Fame", ctx));
    return;
  }
  if ( /^Mechanics|^Everything you own|^On release/i.test(x) || x.length > 120 ) return;
  if ( /rolls? on the Personal Effects/i.test(x) || /^[+-]?\d+D?\d*x?[\d,]* ?(cr|in credits)|1D10x\d+/i.test(x) || /^[+-]\d|^Empathy:/i.test(x) ) {
    line.push(...applyEffect(ch, x.replace(/^1D10x/, "+1D10x"), ctx));
    return;
  }
  const found = ctx.resolve(x.replace(/ at \d+%\.?$/, "").replace(/\.$/, "")) || (auto && ctx.resolve(x.split(" (")[0]));
  if ( found?.skill && (auto || !kit.gear.findRef(kit.gear.parseGear(x).n) || /FT\b|^(Authority|Hand to Hand|Body Armor|Combat Armor)/.test(x)) ) {
    const local = /Local Expert/.test(found.skill.n);
    const gained = gainSkill(ch, found, ctx, {focus: local ? (/colony|settlement|territory/i.exec(x) || ["home"])[0] : undefined, env: S.env});
    if ( gained ) line.push(gained);
    return;
  }
  // "A in place of the B": B is taken away.
  let gear = x;
  const swap = /^(.*) in place of the (.*?)(?:$|;)/i.exec(gear);
  if ( swap ) {
    const i = ch.items.findIndex(item => nameKey(item.name).includes(nameKey(swap[2])));
    if ( i >= 0 ) ch.items.splice(i, 1);
    gear = swap[1];
  }
  const career = ctx.careers[S.id];
  const made = kit.gear.addItem(ch, gear, {...kit.quality, force: forcedQuality(ch, S, career, gear, kit.gear.parseGear, ctx.d)});
  if ( made ) {
    markIssued(ch, S);
    line.push(`Gear: ${made}`);
  }
}

/** The item just added was issued by this career, so Mustering Out keeps it and says so. */
function markIssued(ch, S) {
  ch.items[ch.items.length - 1].issued = S.name;
}

/**
 * What the effect reader needs to know while a career is being served: the career, the Assignment, the type, the rank
 * record, how much pay is worth, and the way to promote or demote. A port of the app's `context()`.
 * @param {object} base  `context()` from chargen.mjs plus `careers`, `talents`, `stressors`, and `gear`.
 */
export function careerContext(ch, S, base) {
  const career = base.careers[S.id];
  const assign = career.assign.find(a => a.name === S.assign) || career.assign[0];
  const sub = career.subs && career.subs.find(x => x.name === S.sub);
  const ctx = {
    ...base, career, assign, subx: sub, S, home: "home settlement", pay: (sub && sub.pay) || assign.pay || 1, tier: 100 * (assign.pay || 1),
    sevMod: S.sevMod || 0, war: MILITARY.includes(S.id), dayWork: S.dayWork,
    lifeSkills: career.personal.slice(1, 3).flatMap(p => p.rows).filter(Boolean),
    // A note kept on the character for something that has no number: a perk of the career.
    note: text => {
      const line = `${career.name}: ${text}`;
      ch.perks ??= [];
      if ( !ch.perks.some(p => p.text === line) ) ch.perks.push({text: line});
    }
  };
  // A result can ask for a Setback or an Ally by name.
  ctx.lifeEvent = which => lifeEvent(ch, ctx, which);
  /** Move up (or down, with a negative number) the rank table. A type that tops out at a rank hands the character on to the next type up. */
  ctx.promote = n => {
    const ladder = career.ranks[S.ladder];
    const top = Math.min(ladder.rows.length, sub && sub.top ? sub.top : 99), was = S.rank;
    if ( n < 0 ) S.rank = Math.max(1, S.rank + n);
    else {
      S.rank = Math.min(top, S.rank + n);
      if ( sub && sub.top && was + n > sub.top ) moveUp(ctx, was + n);
    }
    const title = ladder.rows[S.rank - 1].title, bonus = [];
    if ( S.rank > was ) rankBonus(ch, ctx, S, was + 1, S.rank, bonus);
    if ( n > 0 ) bonus.push(...reissue(ch, S, career, base.d));
    return `${S.rank > was ? "Promoted" : S.rank < was ? "Demoted" : "Still"}: Rank ${S.rank}, ${title}${bonus.length ? `; ${bonus.join("; ")}` : ""}`;
  };
  return ctx;
}

/** A type that has no room above a rank (a small crew's captain) is replaced by the next type up that has. */
function moveUp(ctx, rank) {
  const {career, S} = ctx;
  const higher = career.subs.filter(x => (x.top || 0) >= rank);
  if ( !higher.length ) return;
  const next = higher.sort((a, b) => a.top - b.top)[0];
  S.sub = next.name;
  ctx.subx = next;
  ctx.pay = next.pay || 1;
  S.rank = rank;
  ctx.note(`Taken up into a ${next.name} at Rank ${rank}`);
}

/**
 * Enter a career. Rolls Recruitment (unless the entry is guaranteed), picks the Assignment, sets the starting Rank and
 * hands out the automatic skills, hardening and Talent.
 *
 * @param {object} ch   The character, in the app's shape.
 * @param {string} id   The career's id.
 * @param {object} ctx  `context()` from chargen.mjs plus `careers` (data/careers), `talents` and `stressors`.
 * @param {object} [o]  `{sub, assign, track, guarantee, sponsor, back}`: what the player chose. `back` is the career
 *   record of a career the character is returning to (no Recruitment, no new gear).
 * @returns {boolean} Whether the character was accepted.
 */
export function enterCareer(ch, id, ctx, o = {}) {
  const {d, choose} = ctx;
  const career = ctx.careers[id], line = [], back = o.back;
  const entry = {t: career.name, age: ch.age, lines: line};
  if ( !back ) ch.history.push(entry);

  // The type (an operator, a cartel...) comes first. Only Corporate picks its Assignment before Recruitment.
  const sub = career.subs
    ? (o.sub != null && career.subs[o.sub] ? career.subs[o.sub] : id === "smugglers" ? choose(career.subs, `${career.name}: choose a type`, x => x.name) : rowFor(career.subs, d(10, `${career.name}: what kind of ${id === "criminals" ? "organization" : "outfit"}`, {table: career.subs.map(x => [x.lo, Math.min(x.hi, 99), x.name])})))
    : null;
  let assignment = back ? career.assign.find(a => a.name === back.assign) : id === "corporate" ? chooseAssignment(ch, career, o.assign, ctx) : null;
  const track = o.track || (id === "navy" ? (ch.attr.Intellect >= 65 && !college(ch) ? "officer" : "enlisted") : college(ch) ? "upper" : "lower");

  if ( !back ) {
    let odds = recruitOdds(ch, career, {sub, assign: assignment, track}), accepted = true;
    if ( o.sponsor ) {
      odds = [];
      line.push("Hired by your sponsor, with no Recruitment roll");
    }
    const rolls = odds.map(x => d(100, `Recruitment: ${x.a}`, {check: {tn: x.tn}, table: [[1, 1, "Success"], [2, Math.min(99, x.tn), "Success"], [Math.max(2, x.tn + 1), 99, "Failure"], [100, 100, "Failure"]].filter(r => r[0] <= r[1])}));
    odds.forEach((x, i) => {
      const r = rolls[i], hit = r === 1 || (r !== 100 && r <= x.tn);
      line.push(`Recruitment: ${x.a} ${attr(ch, x.a)}, Target ${x.tn}, rolled ${r}: ${hit ? "success" : "failure"}${o.guarantee && !hit ? " (entry set by you)" : ""}`);
      if ( !hit ) accepted = false;
    });
    ch.recruitMod = 0;
    if ( !accepted && !o.guarantee ) {
      if ( id === "criminals" ) line.push(...applyEffect(ch, "+3D10 Stress (Violence: Bodily Trauma)", ctx));
      entry.t = `${career.name}: not accepted`;
      ch.outTried = (ch.outTried || 0) + 1;
      return false;
    }
    if ( !ch.careers.length && !ch.adult ) {
      ch.adult = 1;
      if ( MILITARY.includes(id) || id === "government" ) ch.age = Math.max(ch.age, 18);
    }
  }

  ch.outTried = (ch.outTried || 0) + 1;
  // An Industry Perk belongs to the industry: leaving it for another career turns the Talent into an Enhanced Skill.
  for ( const t of ch.talents ) {
    if ( t.perk && !t.life && id !== "incarceration" && !back && t.career !== id && t.career !== "university" ) {
      t.perk = 0;
      line.push(`${t.n}: Industry Perk lost, now an Enhanced Skill`);
    }
  }

  assignment ??= chooseAssignment(ch, career, o.assign, ctx);

  // The rank table, and where on it the character starts.
  let ladder = career.ranks[0], start = 1;
  const officer = career.ranks.findIndex(r => /officer/i.test(r.title));
  if ( career.ranks.length > 1 ) {
    if ( id === "belters" ) ladder = career.ranks[ch.belter ? 0 : 1];
    else if ( id === "intelligence" ) ladder = career.ranks[/analy|psy|tech|crypt|hack|cyber|admin|science/i.test(assignment.name) ? 1 : 0];
    else if ( id === "spacers" ) ladder = career.ranks[/engineer/i.test(assignment.name) ? 1 : 0];
    else if ( officer >= 0 ) ladder = career.ranks[(id === "navy" && track === "officer") || college(ch) ? officer : 0];
    else ladder = career.ranks[track === "upper" && college(ch) ? 1 : 0];
  }
  if ( id === "corporate" && career.startBySoc ) {
    for ( const s of career.startBySoc ) if ( ch.attr["Social Background"] >= s.min ) start = Math.max(start, s.rank);
  }
  if ( id === "criminals" ) start = ch.careers.some(c => c.id === "recon") ? 3 : militaryBefore(ch).length ? 2 : 1;

  const S = ch.career = back || {
    id, name: career.name, assign: assignment.name, group: assignment.group, sub: sub ? sub.name : null, ladder: career.ranks.indexOf(ladder),
    rank: start, terms: 0, years: 0, merits: 0, demerits: 0, advMod: 0, findings: 0, from: ch.age, env: ch.origin.env
  };

  if ( id === "navy" && track === "officer" && !back && !college(ch) ) {
    ch.age += 4;
    const graduation = d(10, "Naval Academy graduation, with the Intellect DM", {mod: dm(ch, "Intellect")}) + dm(ch, "Intellect");
    line.push(`Naval Academy, four years. Graduation ${graduation}`);
    if ( graduation <= 1 ) {
      S.ladder = 0;
      S.rank = 1;
      line.push("Commission revoked: Enlisted");
    } else S.rank = graduation <= 4 ? 1 : graduation <= 7 ? 2 : graduation <= 9 ? 3 : 4;
  }

  entry.age = ch.age;
  entry.t = `${back ? "Return to " : ""}${career.name}: ${assignment.name}${sub ? `, ${sub.name}` : ""}`;
  if ( back ) {
    ch.history.push(entry);
    return true;
  }

  const kit = career.gear;
  const supplies = {gear: createGear({weapons: ctx.weapons, armor: ctx.armor, items: ctx.items, cards: ctx.cards}, d), quality: {}};
  const quality = supplies.gear.parseGear(kit.quality);
  supplies.quality = {q: quality.q, c: quality.c};
  const here = careerContext(ch, S, {...ctx, gear: supplies.gear});
  line.push(ladder ? `Rank ${S.rank}, ${ladder.rows[S.rank - 1].title}` : "");
  if ( sub && (sub.description || sub["what it wants"]) ) entry.story = (sub.description || "").split("\n").join(" ");

  // The automatic skills and the starting gear. A list is split in two by "~~": what comes before it is gear unless a
  // heading says otherwise.
  const side = id === "belters" ? (ch.belter ? "native" : "corporate") : null;
  let gear = false;
  for ( const raw of kit.items.concat(["~~"], kit.auto) ) {
    if ( raw === "~~" ) { gear = false; continue; }
    const m = /^(native|corporate)::(.*)$/.exec(raw), x = m ? m[2] : raw;
    if ( m && m[1] !== side ) continue;
    if ( /^Gear:|^Issued to all|^Career Skills/i.test(x) ) { gear = /gear|issued/i.test(x); continue; }
    startLine(ch, here, x, kit.auto.includes(raw) && !gear, S, line, supplies);
  }
  for ( const x of assignment.gear || [] ) startLine(ch, here, x, false, S, line, supplies);
  if ( sub?.issue ) {
    for ( const x of sub.issue.split(/[;\n]/) ) if ( !/deployment|pay ?x|x ?pay|recruit/i.test(x) && x.trim() ) startLine(ch, here, x.trim(), false, S, line, supplies);
  }
  if ( sub?.effect && /\+1D10x\d+cr at the start/i.test(sub.effect) ) line.push(...applyEffect(ch, /\+1D10x\d+cr/i.exec(sub.effect)[0], here));
  if ( sub && /Injury Severity/.test(sub.effect || "") ) S.sevMod = 1;
  for ( const outfit of kit.outfits.slice(0, 2) ) {
    const name = outfit.name.replace(/\s*\[.*$/, "").replace(/\s*Used .*$|\s*Your day.*$/, "").replace(/[.:]+$/, "");
    if ( !ch.items.some(i => nameKey(i.name) === nameKey(name)) && name.length < 60 ) {
      const made = supplies.gear.addItem(ch, `${name} (${quality.q || "Standard"}, ${quality.c || "Used"})`, {force: issueQuality(id, standing(ch, S, career), ctx.d)});
      if ( made ) {
        markIssued(ch, S);
        line.push(`Gear: ${made}`);
      }
    }
  }

  // Hardening to kinds of stress.
  const triggersOf = group => ctx.stressors.filter(s => s.g === group);
  if ( career.hardened && !/choice/.test(career.hardened) ) harden(ch, career.hardened);
  else if ( id === "belters" ) harden(ch, "Isolation");
  else if ( id === "recon" ) {
    harden(ch, "Alien");
    for ( const group of ["Violence", "Helplessness", "Isolation", "Attrition"] ) harden(ch, `${group}: ${choose(triggersOf(group), `Hardened to ${group}: choose one`, x => x.n).n}`);
  } else if ( id === "corporate" ) harden(ch, `Attrition: ${choose(["Relentless Pressure to Perform", "Contempt"], "Hardened to Attrition: choose one")}`);
  else if ( id === "academics" ) harden(ch, "Helplessness: Overruled");
  else if ( id === "intelligence" ) harden(ch, `Violence: ${choose(["Inflicting Harm", "Witnessing Death", "Gore"], "Hardened to Violence: choose one")}`);

  if ( id !== "incarceration" ) giveTalent(ch, id === "belters" ? (ch.belter ? "BELTERS NATIVE" : "BELTERS CORPORATE") : TALENT_KEYS[id], id, line, ctx);
  if ( id === "planetary" ) {
    S.dayWork = choose(["Dock Worker", "Mechanical", "Agriculture (Colonial)", "Repair", "Merchant"], "Day Work: choose a trade");
    line.push(`Day Work: ${gainSkill(ch, S.dayWork, ctx)}`);
  }

  // What the rank the character starts at gives.
  rankBonus(ch, here, S, 1, S.rank, line);
  return true;
}
