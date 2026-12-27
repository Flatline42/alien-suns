/**
 * Loads the rules code from the author's web companion app so our engine can be checked against it.
 * The app is one HTML file. Its rule modules (Engine, Effects, Gen, Play, ...) are plain scripts that find each other
 * as globals, so we run them together in one sandbox and take out the ones the tests need.
 *
 * The app is not part of this repository. Point APP_HTML at a copy, or put one at the default path inside the dev
 * root. When it is missing the oracle tests skip themselves.
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import {fileURLToPath} from "node:url";
import {readStartArguments} from "../../tools/lib/app-html.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PATHS = [
  process.env.APP_HTML,
  path.resolve(here, "../../../../../../Alien Suns Material/Character sheet latest/index.html")
].filter(Boolean);

export const appPath = DEFAULT_PATHS.find(p => fs.existsSync(p)) ?? null;

/**
 * @param {object} [options]
 * @param {number[]} [options.dice]  Dice to hand out in order, instead of random ones. The app takes its dice from a
 *                                   function it calls `d(sides)`. Throws if more are asked for than given.
 * @returns {{Engine: object, Play: object, rolls: number[]}|null}
 */
export function loadApp() {
  if ( !appPath ) return null;
  const html = fs.readFileSync(appPath, "utf8");
  const start = html.indexOf("const Docx = (() => {");
  const end = html.indexOf("const Ledger = (() => {");
  const stop = html.indexOf("\nif (typeof module !== 'undefined') module.exports = Ledger;", end);
  if ( start < 0 || end < 0 || stop < 0 ) throw new Error("The app's layout has changed: could not find its rule modules.");
  const source = html.slice(start, stop)
    // Each module ends by exporting itself for Node. Inside the sandbox they are plain globals, so drop those lines.
    .replace(/^if \(typeof module !== 'undefined'\) module\.exports = \w+;?\s*$/gm, "");
  // Careers parsing needs a DOM-free Docx; the rule modules do not call it at load time.
  const context = vm.createContext({console, Math, JSON, Date, setTimeout, clearTimeout, TextDecoder, TextEncoder});
  vm.runInContext(`${source}\nthis.Engine = Engine; this.Effects = Effects; this.Gen = Gen; this.Play = Play; this.Ledger = Ledger;`, context, {filename: "app-rules.js"});

  // The careers and the reference tables (skills, stressors, Break tables...) travel with the page as two JSON objects:
  // UI.start(careers, reference).
  const [careers, reference] = readStartArguments(html);
  context.Gen.init(reference, careers, {});
  return {Engine: context.Engine, Effects: context.Effects, Gen: context.Gen, Play: context.Play, Ledger: context.Ledger, careers, reference};
}
