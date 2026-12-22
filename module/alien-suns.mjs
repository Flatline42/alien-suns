/**
 * Alien Suns system for Foundry VTT v14.
 * Entry point: registers data models, document classes, sheets and hooks.
 */
import CharacterData from "./data/character.mjs";
import SkillData from "./data/skill.mjs";
import AlienSunActor from "./documents/actor.mjs";
import AlienSunActorSheet from "./sheets/actor-sheet.mjs";
import SkillSheet from "./sheets/skill-sheet.mjs";
import {activateCardListeners} from "./rolls/roll-card.mjs";

const {DocumentSheetConfig} = foundry.applications.apps;

Hooks.once("init", () => {
  console.log("Alien Sun | Initializing system");

  CONFIG.Actor.documentClass = AlienSunActor;
  CONFIG.Actor.dataModels = {character: CharacterData, npc: CharacterData};
  CONFIG.Item.dataModels = {skill: SkillData};

  DocumentSheetConfig.registerSheet(Actor, "alien-suns", AlienSunActorSheet, {
    types: ["character", "npc"], makeDefault: true, label: "ALIENSUN.Sheet.Character"
  });
  DocumentSheetConfig.registerSheet(Item, "alien-suns", SkillSheet, {
    types: ["skill"], makeDefault: true, label: "ALIENSUN.Sheet.Skill"
  });

  foundry.applications.handlebars.loadTemplates([
    "systems/alien-suns/templates/chat/roll-card.hbs",
    "systems/alien-suns/templates/dialog/roll-dialog.hbs"
  ]);
});

Hooks.on("renderChatMessageHTML", activateCardListeners);
