# Alien Suns: Foundry VTT System Roadmap

Status: **planning** (system skeleton only, no gameplay code yet)
Target platform: Foundry VTT v14
Rules source of truth: `PLAYER CHARGEN.md` (the rulebook draft). The character sheet spreadsheet (`AS CharSheet V0.6A WIP.xlsx`) is a reference for layout and the calculator only. Where the two disagree, the rulebook wins until the author says otherwise.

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
| Rules authority | Rulebook over spreadsheet (spreadsheet is a layout and calculator reference) |
| Build | `(STR + STA) - AGIL` |
| Difficulty scale | Rulebook table, Obvious +15 down to Despairing -50, chosen from a dropdown. No situational-modifier checklist for now. |
| Result tiers | Rulebook "Making the Roll" table |
| Quality and Condition DMs | Rulebook tables (steps of 10, -50 to +50) |
| Roll | Real Foundry `1d100`, roll at or under the target. Natural 01 is a critical success. Natural 100 is a critical failure, flagged for a fumble (fumble table plugs in later). No "roll criticals" toggle. |
| Target number | base + attribute DM + difficulty + modifiers + Intuition/Conviction spend - pain |
| Intuition / Conviction | Spent in the roll dialog before the roll, 1 point = +1 to target, no cap per roll. Spend is lost even on a failed roll. Depletes current value until XP restores it. Max stays fixed. Conviction only for Social and relevant Combat skills. |
| Pain | Subtracts from the target number. Pain is 0 until injuries exist (Phase 3). |
| Roll UI | Clicking any skill or attribute opens a roll dialog (modelled on Cyberpunk Red). A chat card shows the result. |
| Chat card buttons | Apply buttons on the card. Stress goes to the rolling character, and is live in the first pass. Damage (targeted token, else a picker; possibly GM-only) and Pain come with their phases. Good rolls reduce stress. |
| Skills | Closed list, modelled as owned Items (attribute link, level). The full list is pending from the author, so the spreadsheet's skills are a proof of concept. |
| Framework | ApplicationV2 for every window, `TypeDataModel` for data, no legacy patterns. Future-proof choices are called out as we make them. |
| Look and feel | Close to the spreadsheet (colors, layout, artist's icons). Tune later with the designer. |
| Scope of first pass | Character sheet and skill checks only. No equipment. |
| Repository | Separate git repo rooted at the system folder |

## Open questions (waiting on the rules author)

- Result tiers: the rulebook table and the firearm-hit table use different tier names and multipliers. Which is canonical for damage?
- Does stress of 10+ add a penalty die to every roll (rulebook), or do the CAT tiers at 10/30/50/80/100 apply (spreadsheet)?
- Do injuries reduce the affected attribute permanently, or only location HP?
- Stress reduction on good rolls: exact amounts (spreadsheet has -1 to -3). Not in the rulebook yet.
- Full skill list, with each skill's linked attribute.
- Initiative: implement the Freeze/Flee/Fight table in Foundry's combat tracker?
- Who may apply damage: targeted token, picker, GM-only?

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
