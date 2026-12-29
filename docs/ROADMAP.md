# Alien Suns: Foundry VTT System Roadmap

Status: **planning** (system skeleton only, no gameplay code yet)
Target platform: Foundry VTT v14
Rules source of truth (updated 2026-12-27): the author's web companion app, one folder per version: `Alien Suns Material/Character sheet latest/Versions/<number>/index.html` (the highest number wins; the importer and the oracle tests find it themselves, `APP_HTML` overrides; the older `Character Record.html` has identical rules). It supersedes the older sources below wherever they differ. Older sources: `Actions.pdf` (Preliminary Rule Book, "How Actions Work" and "Action Rules") for rolls, and `PLAYER CHARGEN.md` for character generation. Where the two disagree, `Actions.pdf` wins. The character sheet spreadsheet is a reference for layout only.

---

## Guiding principles

- **Rules as data.** DM tables, difficulty tiers, result tiers, quality and condition tables, and stress triggers live in data files (JSON/JS config), not scattered through sheet code. Changing a rule should be a one-file edit.
- **One roll engine.** Every skill, attribute, initiative, and stress save goes through the same function. The chat card is a view of its result.
- **Derived values are computed, not stored.** DMs, Health, hit-location HP, pain, and AP are calculated in the data model.
- **The rules are still moving.** Anything marked *pending* in the rulebook is stubbed behind a clear extension point rather than guessed.
- **Hand-off ready.** Anyone should be able to install the system on a hosted Foundry from a manifest URL, with no local setup.

---

## Decisions so far

| Topic | Decision |
|---|---|
| Roll | Real Foundry `1d100`, roll at or under the target. A natural 01 (the D100 alone) is a Critical Success (-3 stress) and survives a stress Break. A natural 100 is a Critical Failure and always a Break. |
| Target number (difficulty roll) | skill level + attribute DM + difficulty + modifiers + spent points - pain. For an attribute check the attribute's score replaces the skill level. |
| Target number (opposed roll) | 50 + (your skill + your attribute DM) - their total, + difficulty + modifiers + spent points - pain. "Their total" is typed in. Changed 2026-12-27 to match the web companion app. |
| Difficulty scale | Obvious +30 down to Hail Mary -80 (12 levels), chosen from a dropdown. No situational-modifier checklist for now. |
| Attribute DMs | "Attribute DMs" table in `Actions.pdf` (100 is +11, 116-120 is +15, over 120 is +20). |
| Result tiers | Margin 0-5 is Almost up to Legendary Success at 61+, and Catastrophic Failure at -60 or worse. Stress: Legendary Success -2, Great Success -1, Bad Failure +1, Epic +2, Legendary +3, Catastrophic +4. Each tier also has an attack outcome (damage multipliers, jam and wear), kept as data until combat. |
| Stress dice | D10s subtracted from the D100 (never below 1): CAT-2 1 die (Break on a 10), CAT-3 2 dice (9-10), CAT-4 3 dice (8-10), CAT-5 4 dice (7-10). From CAT-3 a Break also fails a success, except a natural 01. Broken dice are counted: 2 adds a Minor Condition, 3 a Serious one, 4 or more a Catastrophic Response. |
| Stress thresholds | CAT-1 0-24, CAT-2 25-49, CAT-3 50-74, CAT-4 75-99, CAT-5 at 100. Stress is capped at 100; reaching it is a Breaking Point (Serious Condition). |
| Spending attributes | Skill rolls only. Points come from the skill's linked attribute, Intuition (any skill) and Conviction (Social skills); Awareness skills use any of the four senses. 1 point is +1, up to 10 per roll in total, before the roll. Depleted until recovered. |
| Attribute recovery | Each interval rolls 1D4 onto a running sum. Once the sum passes the depleted amount, the attribute is restored and the whole sum is added. |
| Skill improvement | A failed skill check marks the skill automatically. Rolling improvements adds 1D4 + INT DM (never below 0), cap 100, and clears the mark. |
| Pain | 2 x total hit-location HP lost, subtracted from every roll. 0 until injuries exist (Phase 3). |
| Roll UI | Clicking any skill or attribute opens a roll dialog (modelled on Cyberpunk Red). A chat card shows the result. |
| Chat card buttons | Apply buttons on the card. Stress goes to the rolling character, and is live in the first pass. Damage and Pain come with their phases. |
| Skills | Owned Items from the 222-skill list in `data/skills.json` (picker on the sheet; custom skills allowed). Each has the list's category, the attributes it can be rolled with (one chosen, changeable on the skill sheet), an optional focus, a level and an improvement mark. New characters get the eight automatic skills at 25%. A skill sits in the column of its chosen attribute's group. |
| Framework | ApplicationV2 for every window, `TypeDataModel` for data, no legacy patterns. |
| Look and feel | Close to the spreadsheet (colors, layout, the designer's icons). Tune later with the designer. |
| Scope of first pass | Character sheet and skill checks only. No equipment. Damage and combat rules are a separate section, not yet written. |
| Repository | Separate git repo rooted at the system folder. System id `alien-suns`. |

## Direction set 2026-12-27 (web companion app is authoritative)

The rules author maintains a standalone web app (`Character Record.html`). It is his own project and stays separate; this system is built in parallel and follows it. Its logic is the executable spec, so we port it into readable modules and test against it with seeded dice (differential tests), not copy its code.

| Topic | Decision |
|---|---|
| Rules rebuild | Rewrite `rules.mjs` / `engine.mjs` and tests to the app: new result tiers and attack outcomes, crit rules, stress thresholds 25/50/75/100, Break-forced failure, pain = 2 x HP lost, spend rules, difficulty scale. Do first. |
| Careers and skills | Plain JSON under `data/`, extracted from the app's data. The DOCX parser stays in the app. How rule and career updates flow from the app into this system later is undecided; we will work out a path when it comes up. |
| Chargen | A wizard that can run step by step (mostly manual) or in one click, like the app. Uses Foundry's dice. Foundry's own manual-dice option already exists; keep both. |
| Import | Chargen option "Import from web companion app" reads the app's own character JSON. Separate from Foundry's own export/import. The app's format is outside our control, so the importer is isolated and tolerant. |
| Ledger (built 2026-12-27, not yet run in Foundry) | `module/rules/ledger.mjs` (pure port of the app's `Ledger`; checked against it in `tests/ledger.oracle.test.mjs` over 300 random histories). Money on the character is `system.money` (balance per currency, debt, newest-first entries). Money section on the sheet: balances typed by hand become Correction entries, new income/expense, exchange, remove-and-reverse. Seven default currencies; the GM edits rates and adds or removes currencies in System Settings, Currencies (`module/config/currency-settings.mjs`, world setting `currencies`). A currency a character has used cannot be removed. |
| Contacts (built 2026-12-27, not yet run in Foundry) | New Item type `contact` (`module/data/contact.mjs`, sheet `contact-sheet.mjs`): kind Bond / Contact / Ally / Enemy, relationship, affiliation, where, standing and score, living / deceased / missing with when and how, and the app's NPC block. People section on the character sheet. Rolling NPC details is still to do (wizard extras). |
| Gear | Items with condition, armor layers per location, ammo. |
| Push policy | History is pushed to the private GitHub repo `Flatline42/alien-suns` (approved by the user). Commit and push only when asked. |
| Data (done 2026-12-27) | `tools/import-app-data.mjs` copies the app's skills (222), careers (22) and reference tables into `data/` as plain JSON. `data/README.md` explains the files. Career pages name skills loosely, so chargen needs a port of the app's skill-name resolver (`Effects.skill`). |
| Body (done 2026-12-27) | Hit location HP from Build (world setting picks average or (STR+STA)-AGIL; default average, as the app), pain bands per location, Health pool, Bleed Boxes with a bleed round, Action Points, HTH, walk, carry, tolerance, bonds. Attribute, Health, Heat and Fame descriptors come from `module/config/descriptors.mjs`, generated from the app by `tools/generate-descriptors.mjs`. Armor, load and Bulk feed Action Points once gear exists. |
| Gear (first half done 2026-12-27) | Three Item types: `weapon`, `armor`, `gear` (`module/data/gear.mjs`), each with quantity, Quality, Condition (Mint to Ruined), mass, price, Uses, and put-away for loose gear. Armor has AR and AR lost per location, Class, Bulk, Radiological/Thermal/Corrosive with wear, power and air; worn armor layers add up (`module/rules/gear.mjs`). Load and worn Bulk feed Action Points, and the body panel shows AR per location. Items come from the catalogue (`data/reference/*.json`) through a picker. New characters wear a T-Shirt / Blouse and Jeans (Used). Condition, Quality and ammunition tables, layer damage, load and Bulk are checked against the app in `tests/gear.oracle.test.mjs`. Still to do: attacks and damage (uses the weapon's Condition and Quality), reloading and the ammunition reserve, mishaps and wear, Uses spent by rolls. |
| Attacks and damage (done 2026-12-27) | `module/rules/combat.mjs` (pure) ported from the app's `Play.target/attack/mishap/hurt/reload`: weapon skill choice, fire modes, range, thrown and close-quarters modifiers, weapon Condition to hit, damage with Quality, ammunition, STR DM and the result tier's multipliers, Burst/Full-Auto hits (world settings, default 3 and 5), armor (AR, Class, AP rounds, Flechette, Gauss, blunt) with HP through and AR lost, mishaps (jam, drop, toss, fling, misfire) and weapon wear. The attack dialog (`module/rolls/attack*.mjs`) reads the targeted token's armor at the place hit, or takes AR and Class typed in. The card has an Apply damage button for the target's owner or a GM. A gun uses rounds and has a reserve by ammunition name. 'Take a hit' on the body panel applies damage through worn armor. An attack's stress is the result tier's attack figure, not the skill-roll figure. Checked against the app with the same dice in `tests/combat.oracle.test.mjs`. |
| Tools on skill rolls (done 2026-12-27) | "Item used" in the skill roll dialog (`module/rules/tools.mjs`, `module/rolls/check.mjs`): the item's Quality and Condition DMs, one Use spent (or one of a stack, as the app does), and on a failed roll wear and a jam from the attack outcome table, with that outcome's stress. Checked in `tests/tools.oracle.test.mjs`. |
| Stress (done 2026-12-27) | `module/rules/stress.mjs` (pure, dice injected): Break Reaction, Catastrophic Response, psychological Conditions (Minor/Serious, upgrade), Addictions, Emotional Numbing and Depressive Episode attribute loss, Breaking Point at 100, and Composure saves (hardened triggers, tolerance after three saves). A Break is rolled with the roll and shown on the card; its changes go on the actor when the player presses Apply. Composure save dialog and a Stress panel on the sheet. Checked in `tests/stress.oracle.test.mjs`. |
| Career flow (started 2026-12-27) | Too big for one piece, so it goes in slices, each checked against the app with the same dice in `tests/career.oracle.test.mjs` (1200 entries, 20 of 22 careers reached). **Slice 1 done: entering a career** (`module/rules/career.mjs`): Recruitment roll and its DMs, Assignment, rank ladder and starting rank, the Naval Academy, automatic skills, hardening, the career's Talent, Day Work. **Slice 2 done: gear and rank bonuses.** `module/rules/starting-gear.mjs` is the port of the gear parser (`parseGear`, `findRef`, `findCard`, `build`, `addItem`; items in the app's shape; the app's metric/imperial rewriting of descriptions is not ported). `module/rules/benefits.mjs` is the port of `benefit` and `asset`: a rank or Mustering Out result becomes an effect, gear, an asset or a perk. The effect reader gained attribute changes, Personal Effects rolls, goods "worth NcR" and "+10 to Credibility"-style skill bonuses. The test leaves out a case where the starting rank has a bonus line the reader cannot read yet (about 6% of cases: Corporate "Tier cr" signing bonuses, "to any one skill on your Assignment table", signing bonus text with other words); those go on the character's `todo` list. Gear a career issues is the character's to keep when they muster out; the app does the same since the 2026-12-29 version (it was a bug there before). **Slice 3 done in part: the start of a term** (`module/rules/term.mjs`: first-term Assignment skills, later-term skill tables and Talent growth, Contract Deployment incl. groups and the old-style table, the result ladder, "learned the hard way", `applyResult` for a result's lines). The effect reader (`effects.mjs`) is now a complete port of the app's `Effects.line`, and `careerContext` in `career.mjs` is the port of `context()`. `tests/term.oracle.test.mjs` checks 1500 terms up to the life event (20 careers). **Slice 4 done: life events** (`module/rules/life-events.mjs`: the life event roll, Setbacks, Enemies, Allies, Romance, Quiet years, Opportunities; people who die or go missing are kept with `gone`; a result can ask for a Setback or Ally by name). `rollBond` in `origins.mjs` takes given answers so a Romance can add a partner. The term test compares the lines through the life event, the people list and the event title. **Slice 5 done: the end of a term and leaving** (`module/rules/term-end.mjs`: Merits/Demerits/Findings carry-over, Advancement, Officer Candidate School, promotion, cryo-sleep on Interstellar runs, the Aging Check, Left Behind, time apart wearing down Bonds; `module/rules/muster.mjs`: the Satisfaction / Getting Out roll, its result, one benefit per term as cash or Material Benefit, the career record, returning to a waiting career). `tests/term.oracle.test.mjs` now checks 1500 whole terms plus Mustering Out against the app, comparing the whole character. **Slice 6 done: University, Incarceration, The Streets** (`module/rules/special-careers.mjs`: a year of University with funding, the Examination, honors and graduate admission; prison with sentence, facility, stretches, parole and release; Getting Out on The Streets; `afterTerm`, the step after a term: a fired character musters out, a convicted one goes to prison and then back to the waiting career). `tests/special.oracle.test.mjs` checks 600 cases of each against the app, comparing the whole character. **Slice 7 done in part: the whole life and the wizard** (`module/rules/lifepath.mjs`: `livePath`, `joinCareer`, `serveTerm`, `requirement`, `finish`, the port of the app's `all` and `join`; `tests/lifepath.oracle.test.mjs` checks 600 whole lives against `Gen.all`, all 22 careers reached). The "New character" wizard (`module/chargen/wizard.mjs`) asks for a life story (start only, or live a life), whether the character goes to University, and up to three careers with terms (or a random one); the preview shows each term, and Keep makes the actor through the importer. **Not tested in Foundry** (only the template precompile and a Node run of the same calls). **Step-by-step builder written** (`module/chargen/builder.mjs`, `templates/dialog/builder.hbs`, opened by the "Step by step" button of the start dialog): follows the app's workflow (a prompt per die or group with its table and the rolled row highlighted, a die button that rolls through Foundry so physical-dice settings work, Back one roll, Roll the rest, Discard; between steps the career screen with Recruitment Target, Assignment/type, deployment skill, skill table, Mustering Out, Undo). The actor is made when Attributes are kept and rewritten after each step; its sheet is locked (flag `building`, banner with Continue building) until Begin play. **Not run in Foundry yet.** **Still to do:**  NPC details, career history as sheet entries (it is kept as text in the Notes). Not pushed yet: the branch is ahead of origin. |
| Importer (done 2026-12-27) | `module/import/app-character.mjs` (pure, tolerant of missing fields) turns a character file from the app into actor and item data; `import-dialog.mjs` adds an "Import from app" button to the Actors directory. Spent points stay spent, Condition and Quality words become our keys, weapons, armor and gear become items. Cash, funds, debt and the ledger become `system.money`; Bonds, Contacts, Allies and Enemies become `contact` items (2026-12-27). Assets, traits, careers, origin and history are kept as text in the Notes until they have a place. Tested on the sample character in `tests/import.test.mjs`. |
| New character wizard, part 1 (done 2026-12-27) | `module/rules/chargen.mjs` (pure, dice injected) rolls Origin attributes (3 dice x 3, Origin dice, ones rolled again by world setting), height, three distinct Personality Traits with their skills and attribute bonuses, the eight automatic skills at 25% and the starter clothes. `module/rules/skill-names.mjs` is the port of the app's skill-name resolver (`Effects.skill`), with the app's aliases in `data/skill-aliases.json` (made by `tools/import-app-data.mjs`). The character is built in the app's file shape and goes through the importer, so wizard and import share one path. `module/chargen/wizard.mjs`: a "New character" button in the Actors directory, a preview with Keep / Roll again. Checked against the app with the same dice in `tests/chargen.oracle.test.mjs` (600 characters, thousands of skill names). Part 2 (origins, 2026-12-27): `module/rules/origins.mjs` rolls home region, settlement and world, who raised the character, family fortunes, parents, childhood, siblings and the number of starting Bonds; `module/rules/effects.mjs` is the first part of the port of the app's line reader (`Effects.line`): Stress, Fame and Heat, credits, people and gaining skills. Lines it cannot read yet go on the character's `todo` list (shown in the Notes), as the app does. `tests/origins.oracle.test.mjs` checks 1500 characters and every readable line of the life tables against the app. Part 3 (names and Bonds, 2026-12-27): `module/rules/names.mjs` (name lists in `data/names.json`, made by the import tool) gives a character a name that fits a background, and relatives that share it; `origins.mjs` now rolls the starting Bonds (who, where, standing, score; parents lost in childhood stay Bonds, marked deceased; extra siblings are half-siblings). With no name or Origin typed the wizard rolls them, as the app does. `tests/bonds.oracle.test.mjs` checks 1500 whole starts (name, Origin, attributes, family, Bonds) against the app. Still to do: the rest of the line reader (about a fifth of the life-table and career lines are still left to the player: advancement, rank, injuries, Conditions, Assignments), contacts and Bonds as sheet entries (they are kept as text in the Notes), life events, careers and terms, names by ethnicity, NPC details, manual dice entry, step-by-step mode. |
| Web app merge 7.2 (done 2026-12-29, not pushed; live check of Enhancements pending) | Four steps, each checked against the app with seeded dice. **1 Chargen, careers, terms** (`b9c61c5`): starting funds, Origin heights, Fashion colours, gear Quality by standing, ageing by career, Bond time-apart, RECON rules. **2 Armor and clubs** (`934c5a5`): armor Class rule with the Critical Hit glancing blow, Vibro-Edge, guns used as clubs (`armorSoak`, `isClubbed`, `clubWeapon` in `module/rules/combat.mjs`; the attack dialog offers melee skills for a gun). **3 Item fields** (`7abe7ae`): `colour`, `category`, `list` price on items (importer, sheet label, item sheet, picker). **4 Enhancements** (`f63be60`): new `enhancement` Item type (`module/data/enhancement.mjs`, sheet, picker), `module/rules/enh.mjs` (rebuilt parts, random Enhancement, bonus, limb HP, what is needed, Empathy loss) and `enh-effects.mjs` (the app's effect table); attributes get `natural`, `bonus`, `active`; limb HP in the body state; an Enhancements panel on the sheet; importer and wizard/builder generate them. **Not ported on purpose** (milestone "Enhancement follow-ups" or later): Enhancement roll-window situational DMs, skin plating as armor, built-in Enhancement weapons in attacks, tool parts, Enhancement shop and prices, NPC Enhancements, regrade of old characters, the Shop window, Body figure, handedness, NPC dress and Retired duty, Fashion extras. Release 0.1.3 comes after the live check. |
| Order | 1 rules rebuild, 2 data extraction, 3 data model and sheet (locations, HP, pain, health, bleeds), 4 gear and attacks, 5 chargen, 6 ledger, 7 contacts. |

## Open questions (waiting on the rules author)

Answered by the web companion app (2026-12-27): natural 01 under a Break still succeeds; spending is before the roll; improvement gain is never below 0; attribute recovery has no INT DM; stress thresholds; how pain reduces a roll; the Break Reaction and Catastrophic Response tables exist in the app's reference data (now ported).

Settled with the user on 2026-12-27 (follow the web companion app; if the app changes, compare with the oracle tests):
- Injuries reduce location HP only, and pain reduces rolls. They do not lower attributes.
- A stress Break that forces a success to fail is a plain Failure: no stress relief and no stress penalty.
- The attribute DM for a roll is the one before spent points come off.

Still open:
- Damage, combat, initiative and weapons rules beyond what the app implements.

---

## Phases

### Phase 0: Project setup
- [x] Foundry v14 installed in the dev folder, data path inside the project
- [x] System skeleton (`system.json`, entry module, language file)
- [ ] Make the system folder its own git repository
- [ ] `README.md`, `LICENSE`, `.gitignore`, `CHANGELOG.md`
- [ ] Linting and formatting config
- [ ] GitHub Actions release workflow (zip plus `system.json` manifest on tag)
- [ ] Set `manifest` and `download` URLs in `system.json`

### Phase 1: Roll engine and data model (the foundation)
- [ ] Config module: attribute list and groups, DM table, difficulty table, result tiers, quality and condition tables
- [ ] Actor data model (`character`, `npc`): 20 attributes, with Build and Awareness derived
- [ ] Derived stats: attribute DMs and descriptors, Health, Action Points, carry weight
- [ ] `ASRoll` class: target = base + DM + difficulty + modifiers - pain, margin, tier, crit rules
- [ ] Chat card template: roll, target, margin, tier, stress delta, damage multiplier
- [ ] Unit tests for the roll engine (table-driven, run in Node)

### Phase 2: Character sheet
- [ ] ApplicationV2 sheet with tabs (Attributes, Skills, Gear, Health, Background)
- [ ] Attribute panel with roll, active value, DM, and descriptor
- [ ] Skills as owned Items: name, linked attribute, level, rating label
- [ ] Roll dialog: difficulty, modifiers, optional Intuition/Conviction spend
- [ ] Click to roll; shift-click for a quick roll
- [ ] Styling pass (clean, readable, print-friendly)

### Phase 3: Health, injury and pain
- [ ] Hit locations with HP derived from Build (head, chest, abdomen, arms, legs)
- [ ] Injury records: type, category (CAT-1 to CAT-5), location, bleed
- [ ] Bleed tracking per round, plus stabilization
- [ ] Pain computed from injuries and applied automatically to rolls
- [ ] Post-combat pain recovery (1D4 + STA DM)
- [ ] Random injury roller (type, location, severity tables)

### Phase 4: Stress, Heat and Fame
- [ ] Stress track with CAT tiers and roll penalties
- [ ] Stressor table as data (category, trigger, success/failure dice)
- [ ] "Roll stress save" action using Composure, with the three-successes-desensitizes rule
- [ ] Companions (up to 10) and stress relief
- [ ] Heat and Fame trackers with label lookups
- [ ] Desensitised condition and the Killing Blow check
- [ ] Addictions (stub, tables partly pending)

### Phase 5: Items, equipment and armor
- [ ] Item types: weapon, armor/outfit, gear, skill
- [ ] Quality and Condition with cumulative DMs and durability rules
- [ ] Weapon classes (0 to VII) and armor classes (0 to VII)
- [ ] Damage resolution: armor soak, class-gated penetration, AP rounds, blunt overflow
- [ ] Weapon range bands and jams
- [ ] Carry weight and bulk, encumbrance and the AP modifier
- [ ] Workshop levels and repair modifiers

### Phase 6: Combat
- [ ] Initiative: Aggressor (Conviction) or Defender (Composure), with the Freeze/Flee/Fight result table
- [ ] Hook into Foundry's combat tracker
- [ ] Action Points per round
- [ ] Defense options (dodge, parry, counter, flee)
- [ ] Surprise attacks
- [ ] Damage application to hit locations and token health

### Phase 7: Character generation
- [ ] Attribute roller (3D10 x 3), with Build and Awareness derived
- [ ] Origins: region, settlement, world
- [ ] Vocations and assignments as data (20 vocations x 10 assignments)
- [ ] Term loop: skills, deployment, results, life events, advancement, aging
- [ ] Mustering out
- [ ] Chargen wizard UI

### Phase 8: Later and unwritten
- Ships and starship combat
- Vehicles
- Full equipment catalogs and compendium packs. Planned (2026-12-29): a Gear Catalogue compendium built from `data/reference/{items,weapons,armor}.json` at build time (with list price, category and mechanics note), so a GM can drag gear onto characters. Needs pack build tooling.
- Corporation table and other lookup tables as rollable tables
- Conditions table (stress CAT-5 breaking point)
- GM tools (NPC generator, difficulty presets)
- Localization beyond English

---

## Proposed repository layout

```
alien-suns/
  system.json
  README.md  LICENSE  CHANGELOG.md  .gitignore
  .github/workflows/release.yml
  docs/            ROADMAP.md, rules reference, design notes
  module/
    alien-suns.mjs  entry point and hooks
    config/        rules tables as data
    data/          actor and item data models
    rolls/         roll engine and chat cards
    sheets/        ApplicationV2 sheets
  templates/       Handlebars templates
  styles/          CSS
  lang/            en.json
  packs/           compendium data
  tests/           roll engine tests
```

## Hand-off plan

1. Tag a release on GitHub. The workflow builds `system.zip` and publishes `system.json`.
2. The host pastes the manifest URL into Foundry's *Install System* dialog.
3. Players need nothing else; no modules are required.

| Web app merge, 2026-12-29 (not released, not yet run in Foundry) | Ported from the new app: issued gear is marked and kept at Mustering Out with the "Issued gear kept" line and the security-codes note (`muster.mjs`, `career.mjs`); Cash for Belters, Colonials, Marines, RECON and Corporate (the importer fills it, `tools/lib/app-html.mjs`) and the "no Cash values" line; gender in made-up names and the end-of-generation appearance step (`module/rules/features.mjs`, also used by the wizard and the step-by-step builder); the exchange fee (`ledger.mjs`, sheet box and D20 button); the full career line as the imported Vocation. **Also ported:** Condition boxes on gear (Mint = 10 boxes, one lost per Condition Level) and a custom skill starting on Awareness. **Not ported:** old characters whose history says "Issued gear handed back" are not given the gear back. Custom skills may already use any attribute (default here is the column's first attribute, the app's is Awareness). |
