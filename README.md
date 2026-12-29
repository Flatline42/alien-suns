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
In Foundry, choose Install System and paste the manifest URL:
`https://github.com/Flatline42/alien-suns/releases/latest/download/system.json`

Players who build or import characters need the world permission **Create Actors** (Game Settings > Configure
Permissions). Foundry gives it to Assistant GMs only by default, so a GM must grant it to Trusted Players (or Players).

Players who set their own character portrait also need **Use File Browser** (to pick an image) and **Upload New Files**
(to add one). If Upload New Files is off for a player's role, Foundry refuses with "Uploads to this folder are
prohibited", which is a world setting and not a bug. Either turn it on for that role, or have the GM upload the portraits
to a shared folder (for example `AlienSuns/PC Portraits`) for players to pick from.

## Development-only bug button
While the system is in development there is a red bug in the scene controls (next to the token tools) that opens the
issue tracker's new-ticket page in a new tab. It is built in for testers and **must be removed before the first public
release**: delete `module/bug-report.mjs`, its import and `getSceneControlButtons` hook in `module/alien-suns.mjs`, the
`.bug-report` rule in `styles/alien-suns.css` and the `BugReport` strings in `lang/en.json`.

## Credits
Icons in `assets/icons/` are the work of the game's designer.
