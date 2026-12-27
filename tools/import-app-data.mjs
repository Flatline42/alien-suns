#!/usr/bin/env node
/**
 * Copy the skills, careers and reference tables out of the author's web companion app into this system's `data/`
 * folder as plain JSON.
 *
 *   node tools/import-app-data.mjs [path/to/index.html]
 *
 * With no path it uses the APP_HTML environment variable, then the dev root's "Character sheet latest" folder.
 * The data is copied as the app has it, not edited. Run it again whenever the author has changed the app, then look at
 * what changed with `git diff data/`.
 *
 * Writes:
 *   data/skills.json              the skill list, with each skill's linked attributes and category
 *   data/careers/<id>.json        one file per career
 *   data/reference/<table>.json   talents, traits, stressors, conditions, addictions, Break tables, injuries,
 *                                 life events, weapons, armor and items
 *   data/source.json              which file this came from (name and checksum) and what was in it
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import vm from "node:vm";
import {readStartArguments} from "./lib/app-html.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const candidates = [
  process.argv[2],
  process.env.APP_HTML,
  path.resolve(root, "../../../../Alien Suns Material/Character sheet latest/index.html")
].filter(Boolean);
const source = candidates.find(p => fs.existsSync(p));
if ( !source ) {
  console.error("Could not find the web companion app. Pass the path to its index.html as the first argument.");
  process.exit(1);
}

const html = fs.readFileSync(source, "utf8");
const [careers, reference] = readStartArguments(html);

/** One space of indentation keeps the files readable and the diffs small. */
const write = (file, data) => {
  const target = path.join(root, "data", file);
  fs.mkdirSync(path.dirname(target), {recursive: true});
  fs.writeFileSync(target, `${JSON.stringify(data, null, 1)}\n`);
};

// Start clean so a career or table the author removed does not linger.
for ( const dir of ["careers", "reference"] ) fs.rmSync(path.join(root, "data", dir), {recursive: true, force: true});

const {skills, ...tables} = reference;
write("skills.json", skills);
for ( const [id, career] of Object.entries(careers) ) write(`careers/${id}.json`, career);
for ( const [name, table] of Object.entries(tables) ) write(`reference/${name}.json`, table);

// The app's list of other names a page may call a skill by ("basic repair" is Repair). An empty value means "no skill".
const aliasLine = html.split("\n").find(line => /^\s*const ALIAS = \{/.test(line));
if ( !aliasLine ) throw new Error("The app's layout has changed: could not find its skill name aliases.");
const aliases = vm.runInNewContext(`(${aliasLine.match(/ALIAS = (\{.*?\});/)[1]})`);
write("skill-aliases.json", aliases);

// The app's name lists, by the background a name fits: [pattern, male, female, either, family] -> an object each.
const poolStart = html.indexOf("  const P = [\n    [/");
const poolEnd = html.indexOf("\n  ].map(([re, m, f, e, l])", poolStart);
if ( poolStart < 0 || poolEnd < 0 ) throw new Error("The app's layout has changed: could not find its name lists.");
const pools = vm.runInNewContext(html.slice(poolStart + "  const P = ".length, poolEnd + 4)).map(([re, male, female, either, family]) => ({
  pattern: re.source, flags: re.flags, male: male.split(","), female: female.split(","), either: either.split(","), family: family.split(",")
}));
write("names.json", pools);

write("source.json", {
  file: path.basename(path.dirname(source)) + "/" + path.basename(source),
  sha256: crypto.createHash("sha256").update(html).digest("hex"),
  counts: {
    skills: skills.length,
    aliases: Object.keys(aliases).length,
    namePools: pools.length,
    careers: Object.keys(careers).length,
    tables: Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, Array.isArray(v) ? v.length : Object.keys(v).length]))
  }
});

console.log(`Imported ${skills.length} skills, ${Object.keys(careers).length} careers and ${Object.keys(tables).length} reference tables from ${path.basename(source)}.`);
