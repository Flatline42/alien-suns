# Alien Suns (Foundry VTT system)

A custom sci-fi RPG system for Foundry VTT **v14**. Work in progress: see [docs/ROADMAP.md](docs/ROADMAP.md).

## Current features
- Character and NPC sheet (ApplicationV2): 20 attributes with DMs, closed-list skills as Items, stress / heat / fame.
- Percentile roll engine: click any attribute or skill, pick a difficulty, add modifiers, spend Intuition / Conviction,
  and get a chat card with the result tier and an **Apply Stress** button.

## Development
Requires Node 24+ (see `.nvmrc`). The rules engine is pure JavaScript and tested without Foundry:

```bash
npm test
```

Layout: `module/config` (rules tables as data), `module/rolls` (roll engine, dialog, chat card), `module/data`
(data models), `module/sheets` (ApplicationV2 sheets), `templates/`, `styles/`, `lang/`.

## Install
A manifest URL will be published with the first GitHub release.

## Credits
Icons in `assets/icons/` are the work of the game's designer.
