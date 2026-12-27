# Alien Suns data

Plain JSON copied from the rules author's web companion app by `tools/import-app-data.mjs`. **Do not edit these files by
hand.** Change the app, then run the importer again and review `git diff data/`.

```
node tools/import-app-data.mjs [path/to/index.html]
```

| File | What it holds |
|---|---|
| `skills.json` | The 222 skills. `n` name, `a` linked attributes (a skill can offer several; `*` means any attribute of choice), `c` category (Academic, Melee, Social and so on), `d` description, `x` extra rules text, `at` the attribute line as printed. |
| `careers/<id>.json` | One file per career (22). Recruitment, term length, assignments with their skill lists, ranks, deployments, results tables, muster-out benefits and so on. Careers with sub-careers (criminals, enforcement, entertainment, spacers, expeditionists, smugglers) keep them under `subs`. |
| `reference/*.json` | Talents, traits, Composure stressors, conditions, addictions, Break Reaction and Catastrophic Response tables, injury tables, life-event tables, weapons, armor and items. |
| `source.json` | The file these came from (name and SHA-256) and what was in it. |

The attribute names in the data ("Intellect", "General Education", "Smell/Taste"...) map to our keys with
`ATTRIBUTE_KEYS` in `module/config/rules.mjs`.

## Things to know

- **Skill names on career pages are loose.** Pages say "CQFT", "Science: Academics", "Pilot", "Legal (Colonial)" and so on.
  The app resolves these to a skill and a focus with its own matching rules (`Effects.skill`). It resolves every
  reference except "+1D10 STR", which is an attribute effect, not a skill. We will need the same resolver when chargen
  is built; `tests/data.test.mjs` does not check these.
- **One fix-up the app makes at load.** It adds Social Background as an attribute of Cooking (Home), because Cooking is
  a Social skill on the character sheet. The data here is as the app ships it, without that fix-up.
- **The app can change.** `tests/data.test.mjs` compares these files with the app when it is on the machine and fails if
  they have drifted, which means "run the importer again".
