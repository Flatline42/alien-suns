# Alien Suns: Foundry VTT System Roadmap

Status: **planning** (system skeleton only, no gameplay code yet)
Target platform: Foundry VTT v14
Rules source of truth: `Actions.pdf` (Preliminary Rule Book, "How Actions Work" and "Action Rules") for rolls, and `PLAYER CHARGEN.md` for character generation. Where the two disagree, `Actions.pdf` wins. The character sheet spreadsheet is a reference for layout only.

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
| Roll | Real Foundry `1d100`, roll at or under the target. A natural 01 (the D100 alone) always succeeds. A natural 100 always fails and is an automatic Break. |
| Target number (difficulty roll) | skill level + attribute DM + difficulty + modifiers + spent points - pain. For an attribute check the attribute's score replaces the skill level. |
| Target number (opposed roll) | 50 + your skill - their skill, + modifiers + spent points - pain. No attribute DM and no difficulty. Chosen from a toggle in the roll dialog. |
| Difficulty scale | Obvious +30 down to Hail Mary -80 (12 levels), chosen from a dropdown. No situational-modifier checklist for now. |
| Attribute DMs | "Attribute DMs" table in `Actions.pdf` (100 is +11, 116-120 is +15, over 120 is +20). |
| Result tiers | "Roll Results" table: margin 0-5 is Pyrrhic Victory up to Legendary Success at 61+, and Catastrophic Failure at -60 or worse. Successes reduce stress (-1 to -5), failures add it (+1 to +4). |
| Stress dice | D10s subtracted from the D100: CAT-2 1 die (Break on a 10), CAT-3 2 dice (9-10), CAT-4 3 dice (8-10), CAT-5 4 dice (7-10). From CAT-3 a Break also fails the roll. Natural 01 / 100 are judged on the D100 alone. |
| Stress thresholds | CAT-1 up to 10, CAT-2 to 30, CAT-3 to 50, CAT-4 to 80, CAT-5 above that. From the spreadsheet; not in the rulebook yet. |
| Spending attributes | Skill rolls only. The skill's linked attribute is spent: 1 point for +1, up to 10 per roll, before the roll. It stays depleted until recovered. The dialog shows the attribute before and after. |
| Attribute recovery | Roll 1D4 against the depleted amount. A roll above it restores the attribute and adds the whole roll. |
| Skill improvement | A failed skill check marks the skill automatically. Rolling improvements adds 1D4 + INT DM (never below 0), cap 100, and clears the mark. |
| Pain | Still applies to rolls (subtracts from the target). 0 until injuries exist (Phase 3). The math is not yet written. |
| Roll UI | Clicking any skill or attribute opens a roll dialog (modelled on Cyberpunk Red). A chat card shows the result. |
| Chat card buttons | Apply buttons on the card. Stress goes to the rolling character, and is live in the first pass. Damage and Pain come with their phases. |
| Skills | Closed list, modelled as owned Items (attribute link, level). The full list is pending from the author, so the spreadsheet's skills are a proof of concept. |
| Framework | ApplicationV2 for every window, `TypeDataModel` for data, no legacy patterns. |
| Look and feel | Close to the spreadsheet (colors, layout, the designer's icons). Tune later with the designer. |
| Scope of first pass | Character sheet and skill checks only. No equipment. Damage and combat rules are a separate section, not yet written. |
| Repository | Separate git repo rooted at the system folder. System id `alien-suns`. |

## Open questions (waiting on the rules author)

- Break Reaction table (Chapter 8). A stress Break and a Critical Failure currently just flag the card.
- Does a natural 01 still succeed when a stress Break would otherwise fail the roll? (Built: yes.)
- Is "spend at any time" really before the roll only? (Built: before the roll.)
- Can the INT DM improvement ever be below 1? (Built: never below 0.)
- Is attribute recovery 1D4 with no INT DM? (Built: yes.)
- Do injuries lower attributes or only location HP?
- How does pain reduce a roll, exactly?
- Stress category thresholds (spreadsheet values in use).
- Full skill list, with each skill's linked attribute.
- Damage, combat, initiative and weapons rules. Weapons are measured in mm, with 1mm being about 1 point of damage (`message.txt`).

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
- Full equipment catalogs and compendium packs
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
