/**
 * Turns a character exported by the author's web companion app into data for this system.
 *
 * Kept apart from the rest of the system on purpose: the app's file format is not ours to control, so everything that
 * knows about it is in this one file. It has no Foundry globals (it can be tested in Node), reads every field
 * defensively (a missing or odd field is skipped, never an error) and reports what it could not bring over.
 */
import {
  ATTRIBUTE_KEYS, CONDITIONS, DEFAULT_CONDITION, DEFAULT_QUALITY, LOCATIONS, QUALITIES, RANGE_BANDS, SKILL_MAX,
  STORED_ATTRIBUTES
} from "../config/rules.mjs";
import {entryAttributes, talentItemData} from "../data/library.mjs";
import {ORIGINS} from "../rules/chargen.mjs";
import {APP_CONDITIONS, APP_QUALITIES, CONTACT_KINDS, NPC_ATTRIBUTES} from "../config/rules.mjs";


const LOST_STATES = ["Deceased", "Missing"];
const text = value => (typeof value === "string" ? value : value == null ? "" : String(value));
const whole = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Math.trunc(Number(value)) : fallback);
const count = (value, fallback = 0) => Math.max(0, whole(value, fallback));
const list = value => (Array.isArray(value) ? value : []);
const object = value => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
const escape = value => text(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const paragraphs = value => text(value).split("\n").filter(Boolean).map(line => `<p>${escape(line)}</p>`).join("");
const perLocation = values => Object.fromEntries(LOCATIONS.map((key, i) => [key, count(list(values)[i])]));

/** Gender is free text in the app. The usual spellings (and the slip "Mail") become Male or Female; anything else is kept as typed. */
export function genderText(value) {
  const typed = text(value).trim();
  if ( /^(m|male|man|mail)$/i.test(typed) ) return "Male";
  if ( /^(f|female|woman)$/i.test(typed) ) return "Female";
  return typed;
}

const conditionKey = name => CONDITIONS[Math.max(0, APP_CONDITIONS.indexOf(name))]?.key ?? DEFAULT_CONDITION;
const qualityKey = name => QUALITIES[APP_QUALITIES.indexOf(name)]?.key ?? DEFAULT_QUALITY;

/** Whether a file looks like a character from the app. */
export function looksLikeAppCharacter(data) {
  return !!data && typeof data === "object" && typeof data.name === "string" && !!data.attr && Array.isArray(data.skills);
}

/** One of the app's items as the data for a weapon, armor or gear item of ours. */
export function convertItem(item) {
  const common = {
    quantity: count(item.qty, 1), quality: qualityKey(item.q), condition: conditionKey(item.c),
    mass: Math.max(0, Number(item.mass) || 0), price: Math.max(0, Number(item.price) || 0), size: text(item.size),
    list: Math.max(0, Number(item.list) || 0), category: text(item.cat), colour: text(item.col),
    availability: text(item.avail), description: paragraphs(item.d), rules: paragraphs(item.mech),
    stored: !!item.stored
  };
  if ( item.max ) common.uses = {value: Math.min(count(item.uses), count(item.max)), max: count(item.max)};

  const weapon = object(item.w);
  const armor = object(item.armor);
  if ( weapon.k === "gun" ) {
    return {name: text(item.name), type: "weapon", img: "icons/svg/sword.svg", system: {
      ...common, kind: "gun", class: text(weapon.cl ?? "0"), damage: count(weapon.dmg),
      skills: weapon.sk === "HWFT" ? ["HWFT: Heavy Weapons Firearms Training"] : [],
      magazine: {value: count(weapon.in), max: count(weapon.mag)}, ammunition: list(weapon.ammo).map(text),
      loaded: text(weapon.load), ranges: RANGE_BANDS.map((band, i) => (Number.isFinite(list(weapon.rng)[i]) ? whole(weapon.rng[i]) : null)),
      rateOfFire: count(weapon.rof), recoil: text(weapon.rec), automatic: !!weapon.auto
    }};
  }
  if ( weapon.k === "melee" ) {
    return {name: text(item.name), type: "weapon", img: "icons/svg/sword.svg", system: {
      ...common, kind: "melee", class: text(weapon.cl ?? "0"), damage: count(weapon.dmg),
      skills: (list(weapon.sks).length ? list(weapon.sks) : [weapon.sk]).filter(Boolean).map(text),
      damageType: text(weapon.type), thrown: !!weapon.thr
    }};
  }
  if ( item.armor ) {
    const reduced = object(armor.rd);
    return {name: text(item.name), type: "armor", img: "icons/svg/shield.svg", system: {
      ...common, stored: false, class: text(armor.cl ?? "0"), rating: perLocation(armor.ar), damage: perLocation(armor.dmg),
      bulk: count(armor.bulk), thermal: count(armor.th), corrosive: count(armor.co), radiological: count(armor.ra),
      reduced: {thermal: count(reduced.th), corrosive: count(reduced.co), radiological: count(reduced.ra)},
      worn: !!item.worn, power: {value: count(item.pow), max: count(item.powMax)}, air: {value: count(item.air), max: count(item.airMax)}
    }};
  }
  return {name: text(item.name), type: "gear", img: "icons/svg/item-bag.svg", system: common};
}

/** One of the app's skills as a skill item. `skillList` is data/skills.json, for the attribute choices the list gives. */
function convertSkill(skill, skillList) {
  const entry = skillList.find(s => s.n === skill.n);
  const attribute = ATTRIBUTE_KEYS[text(skill.a)] ?? (entry ? entryAttributes(entry)[0] : "str");
  const choices = entry ? entryAttributes(entry) : [attribute];
  return {
    name: text(skill.n), type: "skill", img: "icons/svg/d20-grey.svg", system: {
      category: text(skill.c || entry?.c), attributes: choices, attribute: choices.includes(attribute) || !entry ? attribute : choices[0],
      focus: text(skill.f), level: Math.min(SKILL_MAX, count(skill.v)), marked: !!skill.fail,
      description: entry?.d ? paragraphs(entry.d) : "", rules: entry?.x ? paragraphs(entry.x) : ""
    }
  };
}

/**
 * One of the app's talents as a talent item. `table` is the talent list (data/reference/talents.json, by key); without
 * it the talent has no description.
 */
export function convertTalent(talent, table = {}) {
  const entry = table[talent.key] ?? Object.values(table).find(t => t.n === talent.n) ?? {n: text(talent.n), p: text(talent.pn)};
  return talentItemData({...entry, n: text(talent.n) || entry.n}, {
    key: text(talent.key), attribute: ATTRIBUTE_KEYS[text(talent.a)], level: Math.min(SKILL_MAX, count(talent.v)),
    career: text(talent.career), marked: !!talent.fail, perk: !!talent.perk, lifelong: !!talent.life
  });
}

/**
 * One of the app's Enhancements (`mods`) as an item. `table` is the Enhancement list (data/reference/enh.json), for the
 * description. One the player wrote themselves (no `e`) has only a name, a group, a type and a description.
 */
export function convertEnhancement(mod, table = []) {
  const entry = mod.e ? table.find(e => e.n === mod.e) : null;
  return {
    name: text(mod.n), type: "enhancement", img: "icons/svg/upgrade.svg", system: {
      enhancement: entry ? entry.n : "", kind: entry ? entry.t : "", group: text(mod.g) || entry?.g || "Physical",
      quality: qualityKey(mod.q), condition: conditionKey(mod.c), active: mod.on !== 0 && mod.on !== false,
      choice: text(mod.o), skills: list(mod.p).map(text), empathy: count(mod.emp), rebuilt: !!mod.rb,
      kludge: Math.max(-17, Math.min(10, whole(mod.k))),
      uses: {value: count(mod.uses), max: count(mod.max)}, look: text(mod.look), note: text(mod.note),
      typeLabel: entry ? "" : text(mod.type),
      description: paragraphs(entry ? entry.d : mod.d), rules: paragraphs(entry ? entry.m : "")
    }
  };
}

/** The app's `gone` record of a person who died or went missing, as ours. */
function convertGone(gone) {
  const g = object(gone);
  return {term: text(g.term), age: count(g.age), slept: count(g.slept), how: text(g.how)};
}

/** The details the app rolled for a person (the NPC block), as ours. `known` is what the dice or the player already settled. */
function convertNpc(npc, known) {
  const n = object(npc), k = object(known), a = object(n.attr);
  return {
    rolled: !!npc, alias: text(n.alias), gender: text(n.gender ?? k.gender), ethnicity: text(n.eth ?? k.eth), trait: text(n.trait),
    age: count(n.age), asOf: count(n.at), career: text(n.career), job: text(n.job), rank: text(n.rank),
    attributes: Object.fromEntries(NPC_ATTRIBUTES.map(key => [key, count(a[key])])), skills: text(n.skills)
  };
}

/** One of the app's Bonds as a person item. */
export function convertBond(bond) {
  const gone = object(bond.gone);
  return {
    name: text(bond.name) || "Unnamed", type: "contact", img: "icons/svg/mystery-man.svg", system: {
      kind: "Bond", relationship: text(bond.who), where: text(bond.where), standing: text(bond.standing), score: count(bond.score),
      half: !!bond.half, status: LOST_STATES.includes(gone.state) ? gone.state : "Living", gone: convertGone(bond.gone),
      npc: convertNpc(bond.npc, bond.known), note: paragraphs(bond.note)
    }
  };
}

/** One of the app's Contacts, Allies or Enemies as a person item. */
export function convertPerson(person) {
  const kind = CONTACT_KINDS.includes(person.kind) ? person.kind : "Contact", gone = object(person.gone), npc = object(person.npc);
  const name = text(npc.name) || text(person.name) || `${kind}${person.type ? `: ${text(person.type)}` : ""}`;
  return {
    name, type: "contact", img: "icons/svg/mystery-man.svg", system: {
      kind, relationship: text(person.rel), affiliation: text(person.type), source: text(person.from),
      status: LOST_STATES.includes(gone.state) ? gone.state : "Living", gone: convertGone(person.gone),
      npc: convertNpc(person.npc, person.known), note: paragraphs(person.note)
    }
  };
}

/** The app keeps cash apart from the other currencies' funds; here every currency has a balance. */
function convertMoney(app) {
  const balances = {};
  for ( const [key, value] of Object.entries(object(app.funds)) ) if ( Number.isFinite(Number(value)) ) balances[key] = Number(value);
  balances.cr = Number(app.cash) || 0;
  return {
    balances, debt: Math.max(0, Number(app.debt) || 0),
    entries: list(app.ledger).filter(e => e?.cur).map((e, i) => ({
      id: text(e.id) || `import${i}`, date: text(e.date), what: text(e.what), cat: text(e.cat), dir: e.dir === "in" ? "in" : "out",
      amount: Math.abs(Number(e.amt) || 0), cur: text(e.cur)
    }))
  };
}

/** Titled lists as plain text, for the Notes and the Service Record. Empty lists are left out. */
function sections(groups) {
  return groups.filter(([, lines]) => lines.length).map(([title, lines]) => `${title}\n${lines.map(l => `- ${l}`).join("\n")}`).join("\n\n");
}

/** The Service Record: where the character came from, then each career served. */
function serviceRecord(app) {
  const origin = object(app.origin);
  const place = [origin.settlement, origin.region].filter(Boolean).join(", ");
  const start = origin.type && [`${origin.type}. ${ORIGINS[origin.type]?.text ?? ""}`.trim(), place && `Home: ${place}`, origin.world, origin.env, origin.raised].filter(Boolean);
  const careers = list(app.careers).map(c => `${c.name}${c.assign ? `: ${c.assign}` : ""}${c.title ? `, ${c.title}` : ""} (Rank ${c.rank ?? "?"}), ${c.terms ?? "?"} terms, ${c.years ?? "?"} years${c.left ? `, left ${c.left}` : ""}`);
  return [...(start || []), ...careers].join("\n");
}

/** What the app kept that has no place of its own yet, as plain text for the Notes box. */
function summary(app) {
  const origin = object(app.origin);
  return sections([
    ["Family", [origin.siblings && `Siblings: ${list(origin.siblings).length ? list(origin.siblings).join("; ") : "none"}`,
      origin.parents && `A parent was lost when you were ${origin.parents.age}: ${origin.parents.how}`].filter(Boolean)],
    ["Assets", list(app.assets).map(a => a.n).filter(Boolean)],
    ["To resolve by hand", list(app.todo).map(t => `${t.text}${t.from ? ` (${t.from})` : ""}`)],
    ["Perks", list(app.perks).map(p => p.text).filter(Boolean)],
    ["Injuries", list(app.injuries).map(text)]
  ]);
}

/**
 * What the app shows as the Vocation when none is typed: the career being served, or the last one served, with its
 * Assignment and rank title: "Planetary Defense (Battery Crew), Corporal". A career still being served has no title
 * in the export, so it shows only the name and Assignment.
 */
function currentJob(app) {
  const now = object(app.career);
  const job = text(now.name) ? now : object(list(app.careers).at(-1));
  const name = text(job.name);
  if ( !name ) return text(job.assign);
  const assign = text(job.assign), title = text(job.title);
  return `${name}${assign ? ` (${assign})` : ""}${title ? `, ${title}` : ""}`;
}

/**
 * @param {object} app        The parsed export from the app.
 * @param {object[]} [skillList]  data/skills.json.
 * @returns {{actor: object, items: object[], notes: string[]}}
 *   `actor` is the data for a new Actor, `items` its embedded items, and `notes` is what was not brought over.
 */
export function convertAppCharacter(app, skillList = [], talentTable = {}, enhancementList = []) {
  const attr = object(app.attr), spent = object(app.spent), regained = object(app.regained);
  const attributes = {};
  for ( const key of STORED_ATTRIBUTES ) {
    const name = Object.keys(ATTRIBUTE_KEYS).find(n => ATTRIBUTE_KEYS[n] === key);
    // The app takes spent points off the score; here the score stays and the points are kept as spent.
    attributes[key] = {
      value: Math.max(1, count(attr[name], 50) + count(spent[name])), mod: 0, spent: count(spent[name]), regained: count(regained[name])
    };
  }

  const bleedRates = list(app.bleedN), bleedLeft = list(app.bleedLeft);
  const ammo = Object.entries(object(app.ammo)).map(([type, rounds]) => ({type, rounds: count(rounds)})).filter(a => a.type);
  const origin = object(app.origin);

  const system = {
    attributes,
    damage: Object.fromEntries(LOCATIONS.map((key, i) => [key, count(list(app.dmg)[i])])),
    health: {loss: count(app.healthLoss), damage: count(app.healthDmg)},
    bleed: {boxes: Math.min(16, count(app.bleed)), rate: perLocation(bleedRates), rounds: perLocation(bleedLeft.length ? bleedLeft : bleedRates)},
    ammo,
    stress: {value: Math.min(100, count(app.stress))},
    conditions: list(app.conditions).filter(c => c?.n).map(c => ({name: text(c.n), form: c.f === "Minor" ? "Minor" : "Serious", effect: text(c.e)})),
    addictions: list(app.addictions).filter(a => a?.n).map(a => ({
      name: text(a.n), cat: Math.max(1, count(a.cat, 1)), cap: Math.max(1, count(a.cap, 5)), potency: text(a.pot), withdrawal: text(a.wd), cost: text(a.cost)
    })),
    hardened: list(app.hardened).map(text).filter(Boolean),
    saves: Object.entries(object(app.saves)).map(([trigger, n]) => ({trigger, count: count(n)})),
    lifepath: list(app.history).filter(h => h?.t).map(h => ({title: text(h.t), age: text(h.age), rank: text(h.rank), story: text(h.story), lines: list(h.lines).map(text).filter(Boolean)})),
    heat: count(app.heat), fame: whole(app.fame),
    bio: {
      vocation: text(app.vocation) || currentJob(app), homeworld: [origin.settlement, origin.region].filter(Boolean).join(", "), ethnicity: text(app.kin),
      eyes: text(app.eyes), height: app.height ? `${app.height} cm` : "", weight: text(app.weight), hairColor: text(app.hair),
      hairStyle: text(app.style), alias: text(app.alias), age: count(app.age), gender: genderText(app.gender),
      origin: text(origin.type), appearance: text(app.look), serviceRecord: serviceRecord(app)
    },
    traits: list(app.traits).filter(t => t?.n).map(t => ({n: text(t.n), t: text(t.t)})),
    money: convertMoney(app),
    date: text(app.date),
    notes: [text(app.notes), summary(app)].filter(Boolean).join("\n\n")
  };

  const items = [
    ...list(app.skills).filter(s => s?.n).map(s => convertSkill(s, skillList)),
    ...list(app.talents).filter(t => t?.n).map(t => convertTalent(t, talentTable)),
    ...list(app.items).filter(i => i?.name).map(convertItem),
    ...list(app.mods).filter(m => m?.n).map(m => convertEnhancement(m, enhancementList)),
    ...list(app.bonds).filter(Boolean).map(convertBond),
    ...list(app.people).filter(Boolean).map(convertPerson)
  ];

  // What there is no place for yet.
  const notes = [];
  if ( list(app.awards).length || list(app.todo).length ) notes.push("Awards and to-do items");
  return {actor: {name: text(app.name) || "Imported character", type: "character", system}, items, notes};
}
