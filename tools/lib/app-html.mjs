/**
 * Reading the author's web companion app (one HTML file) from our own tools and tests.
 * The app is not part of this repository; see docs/ROADMAP.md.
 */

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

/**
 * Where the author's web companion app is. Each version lives in its own folder, `Versions/<number>/index.html`, in the
 * dev root's "Character sheet latest" folder; the highest number is the newest. `APP_HTML` overrides it.
 * @param {string} devRoot  The dev root, the folder that holds "Alien Suns Material".
 * @returns {string|null}
 */
export function findApp(devRoot) {
  if ( process.env.APP_HTML && fs.existsSync(process.env.APP_HTML) ) return process.env.APP_HTML;
  const folder = path.join(devRoot, "Alien Suns Material", "Character sheet latest");
  const versions = path.join(folder, "Versions");
  const newest = fs.existsSync(versions)
    ? fs.readdirSync(versions).filter(v => fs.existsSync(path.join(versions, v, "index.html")))
      .sort((a, b) => b.localeCompare(a, undefined, {numeric: true}))
    : [];
  const found = newest.length ? path.join(versions, newest[0], "index.html") : path.join(folder, "index.html");
  return fs.existsSync(found) ? found : null;
}

/**
 * Careers whose Mustering Out table has no Cash on the page: the app fills it with values the author set (its `CASH`
 * table and `fillCash`), so the data gets the same.
 * @param {string} html     The whole page.
 * @param {object} careers  The careers, changed in place.
 */
function fillCash(html, careers) {
  const start = html.indexOf("  const CASH = {");
  const end = html.indexOf("\n  };", start);
  if ( start < 0 || end < 0 ) throw new Error("The app's layout has changed: could not find its Cash table.");
  const table = vm.runInNewContext(`(${html.slice(start + "  const CASH = ".length, end + 4)})`);
  for ( const [id, list] of Object.entries(table) ) {
    const career = careers[id];
    const values = list.split(",");
    if ( !career?.muster || career.muster.length !== values.length || career.muster.some(r => /\d/.test(r.cash)) ) continue;
    career.muster.forEach((row, i) => {
      row.cash = `${/D/.test(values[i]) ? values[i] : Number(values[i]).toLocaleString("en-US")}cr`;
    });
    career.warn = (career.warn || []).map(w => /^the Cash column/.test(w)
      ? "the Cash column of the Mustering Out table is empty on the page, so the app uses the Cash values agreed on 28 December 2026" : w);
  }
}

/**
 * "Computer" on a career page is the class of computer that fits the job (the app's `fitComputers` and `DEVICE`): a
 * Tablet with a trade program for some Assignments, a Bracer for others, a Desktop, and a Laptop everywhere else.
 * @param {string} html     The whole page.
 * @param {object} careers  The careers, changed in place.
 */
function fitComputers(html, careers) {
  const line = html.split("\n").find(l => /^\s*const DEVICE = \{/.test(l));
  if ( !line ) throw new Error("The app's layout has changed: could not find its computer table.");
  const devices = vm.runInNewContext(`(${line.match(/DEVICE = (\{.*\});/)[1]})`);
  const swap = (text, to) => typeof text !== "string" ? text
    : text.replace(/^((?:An? |Second |MPAD Standard )?)Computer(?=$|[,.;]| \()/, (m, a) => a + to).replace(/^Personal Workstation\. Computer (?=\()/, "Desktop ");
  for ( const [id, career] of Object.entries(careers) ) {
    const table = devices[id] || {};
    for ( const a of career.assign || [] ) {
      const to = table[a.name] || "Laptop";
      if ( a.gear ) a.gear = a.gear.map(g => swap(g, to));
      if ( table[a.name] === "Bracer" && a.desc ) a.desc = a.desc.replace(/\bComputer;/, "Bracer;");
    }
    for ( const r of [...(career.muster || []), ...(career.tiers || []).flat()] ) r.item = swap(r.item, id === "academics" && /workstation/i.test(r.item) ? "Desktop" : "Laptop");
    for ( const k of career.cards || [] ) if ( k.desc ) k.desc = k.desc.replace(/\ba Handheld or Computer\b/, "a Handheld, Bracer, Tablet or Laptop");
  }
}

/**
 * Read the two JSON objects passed to UI.start(...) at the end of the page.
 * The first holds the careers and the second the reference tables (skills, talents, gear, Break tables and so on).
 * @param {string} html  The whole page.
 * @returns {[object, object]}
 */
export function readStartArguments(html) {
  let i = html.lastIndexOf("UI.start(") + "UI.start(".length;
  const out = [];
  for ( let n = 0; n < 2; n++ ) {
    while ( html[i] !== "{" ) i++;
    let depth = 0, inString = false, j = i;
    for ( ; j < html.length; j++ ) {
      const c = html[j];
      if ( inString ) {
        if ( c === "\\" ) j++;
        else if ( c === '"' ) inString = false;
      } else if ( c === '"' ) inString = true;
      else if ( c === "{" ) depth++;
      else if ( c === "}" && --depth === 0 ) break;
    }
    out.push(JSON.parse(html.slice(i, j + 1)));
    i = j + 1;
  }
  fillCash(html, out[0]);
  fitComputers(html, out[0]);
  return out;
}
