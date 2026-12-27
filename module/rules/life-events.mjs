/**
 * The Life Event at the end of a career term, and the things a result can ask for by name: a Setback, a new Ally, a new
 * Enemy. A port of the app's `lifeEvent`, `event1`, `setback`, `enemy`, `ally` and `what`, with dice handed in so
 * tests/term.oracle.test.mjs can run it side by side with the app.
 *
 * A character is in the app's file shape. People who die or go missing stay on the page, marked with when it happened
 * (`gone`). `ctx` is the career context from career.mjs plus the lists in data/ (`life`, `names`, `addictions`...);
 * `ctx.where` says where in the career the character is, for that note.
 */
import {applyEffect, injury, condition, rollText} from "./effects.mjs";
import {gainSkill} from "./chargen.mjs";
import {rows, rowFor, rollBond} from "./origins.mjs";
import {createNames} from "./names.mjs";

export const LOST = ["Deceased", "Missing"];

/** The people who are still about. */
export const alive = list => list.filter(p => !p.gone);

/**
 * Someone dies or goes missing: they stay on the page, with when it happened and the character's age then.
 * @param {object} [o]  `{state, how, age, term}`: an `age` is the character's own age at the time of a childhood loss.
 * @returns {string}  The line for the history.
 */
export function lose(ch, person, ctx, o = {}) {
  const term = o.term || ctx.where || "";
  const child = o.age !== undefined;
  person.gone = {
    state: o.state || LOST[0], term: term.replace(/, (term|stretch) /i, (a, t) => `, ${t[0].toUpperCase() + t.slice(1).toLowerCase()} `),
    age: child ? o.age : ch.age, slept: child ? 0 : ch.asleep || 0, how: o.how || ""
  };
  return `${person.who !== undefined ? person.name : "They"}: ${person.gone.state.toLowerCase()}, when you were ${person.gone.age}`;
}

/** "They were killed in a fight." as a cause: "Killed in a fight." */
export const cause = text => {
  const s = String(text || "").replace(/^(?:They|Your lover) (?:were |mysteriously )?/i, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const thousands = n => n.toLocaleString("en-US");

/** What the character does about an Enemy: the table roll, and what follows. */
function whatYouDo(ch, line, ctx, foe) {
  const {d} = ctx, life = ctx.life;
  const apply = text => applyEffect(ch, text, ctx);
  const row = rowFor(rows(life, "roll|what you do|what it costs"), d(10)).c;
  line.push(`What you did about it: ${row[0]}`);
  if ( /they are dead/.test(row[1]) ) {
    line.push(...apply("+2D10 Heat. +2D10 Stress (Inflicting Harm)."));
    const k = d(10);
    if ( k >= 6 ) {
      line.push(`Rolled ${k}: they are dead, and whoever backed them is now your Enemy`);
      if ( foe ) lose(ch, foe, ctx, {how: "You killed them."});
      ch.people.push({kind: "Enemy", type: "", note: "whoever backed the person you killed", from: "Life Events"});
    } else line.push(`Rolled ${k}: they survived`);
  } else if ( /It comes back/.test(row[1]) ) {
    const k = d(10);
    if ( k <= 5 ) {
      line.push(`Rolled ${k}: it came back on you`);
      line.push(...apply("+1D10 Heat"));
    } else line.push(`Rolled ${k}: it worked, and they lost their backing`);
  } else if ( /Stress/.test(row[1]) ) line.push(...apply(row[1].split(".")[0]));
}

/** A new Enemy: who is angry, how they feel, what they have behind them. */
export function newEnemy(ch, line, ctx) {
  const {d} = ctx, life = ctx.life;
  const apply = text => applyEffect(ch, text, ctx);
  const foe = {kind: "Enemy"};
  const rolls = [d(10), d(10), d(10)];
  const who = rowFor(rows(life, "roll|who s pissed|what happened"), rolls[0]).c;
  const feeling = rowFor(rows(life, "roll|feelings"), rolls[1]).c[0];
  const backing = rowFor(rows(life, "roll|backing|effect"), rolls[2]).c;
  const name = who[0].replace(/^(?:A|An) /, "");
  let back = backing[0].split("\n");
  if ( back.length > 1 ) {
    const r = d(10);
    const found = back.map(x => /^(\d+)(?:-(\d+))?:?\s*(.*)$/.exec(x)).filter(Boolean).find(g => r >= Number(g[1]) && r <= Number(g[2] || g[1]));
    back = found ? found[3] : back[0];
  } else back = back[0];
  const many = /small crew/i.test(back) ? rollText("1D10", d) : /family|work crew|ship crew/i.test(back) ? rollText("3D10", d) : 0;
  const what = who[1].split("Roll once")[0].trim();
  ch.people.push(Object.assign(foe, {type: "", rel: who[0], note: `${what} ${feeling}`, from: "Life Events", back, many}));
  line.push(`Enemy: ${name}. ${what}`, `${feeling} Backing: ${back}${many ? ` ${many} people.` : ""}`);
  if ( /Injuries Tables/.test(who[1]) ) {
    if ( d(10) <= 5 ) line.push(injury(ch, undefined, undefined, ctx));
    else line.push("They were the one injured");
  }
  if ( !/^None/.test(backing[1]) ) line.push(...apply(backing[1]));
  whatYouDo(ch, line, ctx, foe);
}

/** A new Ally: a gender, a background and how they are related to the character, then a name. */
export function newAlly(ch, line, ctx) {
  const {d} = ctx, life = ctx.life;
  const table = life["roll|background|roll|relationship"][0].r;
  const rolls = [d(10), d(10), d(10)];
  const gender = rolls[0] <= 4 ? "Male" : rolls[0] <= 6 ? "Androgynous" : "Female";
  const background = table[rolls[1] - 1][1], relationship = table[rolls[2] - 1][3];
  const name = createNames(ctx.names, d).person(gender, background);
  ch.people.push({kind: "Ally", type: "", rel: relationship, note: "", from: "Life Events", known: {name, gender, eth: background}});
  line.push(`Ally: ${name}. Gender: ${gender}. Ethnicity: ${background}. Relationship: ${relationship}`);
}

/** A Setback: the table roll, then what each kind of setback does. */
function setback(ch, line, ctx) {
  const {d} = ctx, life = ctx.life;
  const apply = text => applyEffect(ch, text, ctx);
  const table = life["roll|setback"][0].r;
  const r = d(10);
  const cell = table[r - 1][1];
  const T = cell.split("\n").map(x => x.replace(/\s*\u27a4.*$/, "")).filter(Boolean);
  const goes = /What Are You Going/i.test(cell);
  const heading = T[0].replace(/\+\d+D\d+ (?:Stress|Heat)\.?/g, "").trim();
  line.push(heading);
  if ( r !== 4 && /\+\d+D\d+/.test(T[0]) ) line.push(...apply(T[0]));

  if ( r === 1 ) {
    const lostCredits = rollText("1D10x1000", d), paid = Math.min(ch.cash, lostCredits);
    ch.cash -= paid;
    ch.debt += lostCredits - paid;
    line.push(`Lost ${thousands(lostCredits)}cr`);
    if ( lostCredits > paid ) {
      ch.people.push({kind: "Enemy", type: "Gambling ring", rel: "You owe them money", note: `You lost badly and could not pay. You still owe ${thousands(lostCredits - paid)}cr.`, from: "Life Events", back: "gambling ring"});
      line.push(`${thousands(lostCredits - paid)}cr of it is owed; the ring is now an Enemy`);
    }
    return;
  }
  if ( r === 4 ) line.push(...apply("+2D10 Stress"));
  if ( /Enemy/.test(T[0]) ) line.push(...apply("Gain one Corporate Enemy"));
  const options = T.slice(1).filter(x => /^\d+(?:-\d+)?:/.test(x));
  const k = options.length ? d(10) : 0;
  for ( const x of T.slice(1) ) {
    const g = /^(\d+)(?:-(\d+))?:\s*(.*)$/.exec(x);
    if ( g && k >= Number(g[1]) && k <= Number(g[2] || g[1]) ) {
      const text = g[3];
      line.push(`Rolled ${k}: ${text.replace(/\s*\+\d+(?:D\d+)?[^.]*\.?/g, "").trim()}`);
      line.push(...apply(text.replace(/You were jailed for 1D10 months\. |You were held for ransom for 1D10 months\. /, "")));
    }
  }
  if ( r === 5 ) line.push(injury(ch, undefined, undefined, ctx));
  if ( r === 6 ) {
    if ( alive(ch.bonds).length ) {
      const bond = ctx.choose(alive(ch.bonds));
      const said = line.map(x => /^Rolled \d+: (They .*)$/.exec(x)).filter(Boolean).pop();
      line.push(`It was ${bond.name} (${bond.who.toLowerCase()})`, lose(ch, bond, ctx, {how: cause(said && said[1])}));
    }
    line.push(...apply("+3D10 Stress (Loss of a Companion)"));
  }
  if ( r === 10 ) line.push(condition(ch, ctx));
  if ( goes ) whatYouDo(ch, line, ctx);
}

/** A love affair: a tragedy, problems, a happy one, or a night of it. */
function romance(ch, line, ctx) {
  const {d} = ctx, life = ctx.life;
  const apply = text => applyEffect(ch, text, ctx);
  const q = d(10);
  const partner = alive(ch.bonds).find(b => /partner|husband|wife/i.test(b.who));
  const stands = () => line.push(`How it stands now: ${rowFor(rows(life, "roll|feelings", 1), d(10)).c[0]}`);
  if ( q === 1 ) {
    const t = d(10), text = life["roll|what happened"][2].r[t - 1][1];
    line.push(`A tragic love affair. ${text}`);
    const gone = [1, 2, 7, 8].includes(t);
    if ( partner && gone ) {
      line.push(lose(ch, partner, ctx, {state: LOST[t === 2 ? 1 : 0], how: cause(text)}));
      line.push(...apply("+3D10 Stress (Loss of a Companion)"));
    } else {
      if ( partner ) {
        partner.score -= d(10) + d(10);
        if ( partner.score <= 0 ) {
          ch.bonds.splice(ch.bonds.indexOf(partner), 1);
          line.push(`The Bond with ${partner.name} is broken`);
        } else line.push(`${partner.name}: Bond falls to ${partner.score}`);
      }
      line.push(...apply("+2D10 Stress"));
    }
    // A dead or vanished lover ends it.
    if ( !gone ) stands();
  } else if ( q <= 3 || q >= 7 ) {
    const good = q >= 7;
    line.push(good ? "A happy love affair." : `A love affair with problems. ${rowFor(rows(life, "roll|the problem"), d(10)).c[0]}`);
    if ( partner ) {
      const v = d(10);
      partner.score = Math.max(0, Math.min(ch.attr.Empathy, partner.score + (good ? v : -v)));
      line.push(`${partner.name}: Bond ${good ? "rises" : "falls"} to ${partner.score}`);
      if ( !partner.score ) ch.bonds.splice(ch.bonds.indexOf(partner), 1);
    } else if ( alive(ch.bonds).length < Math.floor(ch.attr.Empathy / 10) ) {
      line.push(rollBond(ch, false, ctx, createNames(ctx.names, d), life, {who: "A partner", where: "With you, or close by", st: good ? ["Close", "", "+5"] : ["Strained", "", "-10"]}));
    }
    if ( !good ) stands();
  } else {
    line.push("One night stands and hot dates.");
    line.push(...apply("-1D6 Stress"));
  }
}

/**
 * One life event. `force` is "Setbacks" or "Allies" when a result asks for that one; otherwise it is rolled.
 * @returns {string[]}  The lines for the history; the first says what the event was.
 */
export function lifeEvent(ch, ctx, force) {
  const {d} = ctx, life = ctx.life;
  const apply = text => applyEffect(ch, text, ctx);
  const line = [];
  const r = force === "Setbacks" ? 1 : force === "Allies" ? 0 : d(10);
  if ( r === 0 ) { newAlly(ch, line, ctx); return line; }
  if ( r === 1 ) {
    if ( !force ) line.push("Setbacks.");
    setback(ch, line, ctx);
  } else if ( r === 2 ) {
    if ( d(10) <= 5 ) {
      line.push("You made an Enemy.");
      newEnemy(ch, line, ctx);
    } else {
      line.push("You made an Ally.");
      newAlly(ch, line, ctx);
    }
  } else if ( r <= 5 ) {
    const t = rowFor(rows(life, "roll|what happened", 1), d(10)).c[0].split("\n");
    line.push(t[0]);
    for ( const x of t.slice(1) ) {
      if ( /When a successful roll|Reduces Stress by .* when used/i.test(x) ) continue;
      line.push(...apply(x.replace(/^Gain a Local Contact \/ Friend/i, "Gain one Local Contact").replace("Life Skills Tables", "Life Skills Table")));
    }
  } else if ( r <= 8 ) romance(ch, line, ctx);
  else {
    const t = rowFor(rows(life, "roll|opportunity"), d(10)).c[0].split("\n");
    line.push(t[0].replace(/ Gain one Ally\.$/, ""));
    if ( /Gain one Ally/.test(t[0]) ) {
      const k = d(10);
      const office = k <= 4 ? "Law Enforcement" : k <= 7 ? "Colonial Attorney's Office" : "Colonial Director's Office";
      ch.people.push({kind: "Ally", type: "Government", note: office, from: "Life Events"});
      line.push(`Ally: ${office}`);
    } else {
      for ( const x of t.slice(1) ) {
        if ( !/Gain|\+1D10x|^\+10|CQFT/.test(x) ) continue;
        if ( /CQFT/.test(x) ) line.push(gainSkill(ch, "CQFT", ctx, {add: 15}));
        else line.push(...apply(x));
      }
    }
  }
  return line.filter(Boolean);
}
