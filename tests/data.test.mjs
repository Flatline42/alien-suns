import {test, describe} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {ATTRIBUTE_KEYS, SKILL_ATTRIBUTE_FIXES, SOCIAL_SKILL_CATEGORIES, STARTER_SKILLS} from "../module/config/rules.mjs";
import {appPath} from "./oracle/load-app.mjs";
import {readStartArguments} from "../tools/lib/app-html.mjs";

const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data");
const read = file => JSON.parse(fs.readFileSync(path.join(dataDir, file), "utf8"));
const careerFiles = fs.readdirSync(path.join(dataDir, "careers")).filter(f => f.endsWith(".json"));

describe("skills", () => {
  const skills = read("skills.json");

  test("every skill has a name, a description, a category and at least one linked attribute", () => {
    for ( const s of skills ) {
      assert.ok(s.n && s.c && s.d, `skill ${JSON.stringify(s.n)} is missing a field`);
      assert.ok(Array.isArray(s.a) && s.a.length, `${s.n} has no linked attribute`);
    }
  });

  test("names are unique", () => {
    assert.equal(new Set(skills.map(s => s.n)).size, skills.length);
  });

  test("linked attributes are ones we know (or * for any)", () => {
    for ( const s of skills ) {
      for ( const a of s.a ) assert.ok(a === "*" || ATTRIBUTE_KEYS[a], `${s.n}: unknown attribute ${a}`);
    }
  });
});

describe("skills the system refers to by name", () => {
  const skills = read("skills.json");
  const byName = new Map(skills.map(s => [s.n, s]));

  test("every starter skill is in the skill list", () => {
    for ( const name of STARTER_SKILLS ) assert.ok(byName.has(name), name);
  });

  test("every skill with a fixed attribute is in the list", () => {
    for ( const name of Object.keys(SKILL_ATTRIBUTE_FIXES) ) assert.ok(byName.has(name), name);
  });

  test("the Social categories exist", () => {
    const categories = new Set(skills.map(s => s.c));
    for ( const c of SOCIAL_SKILL_CATEGORIES ) assert.ok(categories.has(c), c);
  });
});

describe("careers", () => {
  test("22 careers, each file named for its id", () => {
    assert.equal(careerFiles.length, 22);
    for ( const file of careerFiles ) {
      const career = read(`careers/${file}`);
      assert.equal(`${career.id}.json`, file);
      assert.ok(career.name && career.recruit && career.termYears, `${file} is missing basics`);
    }
  });

  test("careers with an assignment list name skills on every assignment", () => {
    for ( const file of careerFiles ) {
      const career = read(`careers/${file}`);
      for ( const a of career.assign ?? [] ) assert.ok(a.name && a.skills?.length, `${file}: assignment ${a.name}`);
    }
  });
});

describe("reference tables", () => {
  test("every table listed in source.json exists and has its recorded size", () => {
    const {counts} = read("source.json");
    for ( const [name, count] of Object.entries(counts.tables) ) {
      const table = read(`reference/${name}.json`);
      assert.equal(Array.isArray(table) ? table.length : Object.keys(table).length, count, name);
    }
  });

  test("Break tables cover a D10 without gaps", () => {
    for ( const name of ["breaks", "catas"] ) {
      let next = 1;
      for ( const row of read(`reference/${name}.json`) ) {
        assert.equal(row.lo, next, `${name} row ${row.c[0]}`);
        next = row.hi + 1;
      }
      assert.equal(next, 11, `${name} should end at 10`);
    }
  });
});

describe("data is current with the app", {skip: appPath ? false : "the web companion app is not on this machine"}, () => {
  test("re-running tools/import-app-data.mjs would change nothing", () => {
    const [careers, reference] = readStartArguments(fs.readFileSync(appPath, "utf8"));
    const {skills, ...tables} = reference;
    const same = (file, value) => assert.deepEqual(read(file), JSON.parse(JSON.stringify(value)), `${file} has drifted: run the importer`);
    same("skills.json", skills);
    for ( const [id, career] of Object.entries(careers) ) same(`careers/${id}.json`, career);
    for ( const [name, table] of Object.entries(tables) ) same(`reference/${name}.json`, table);
  });
});
