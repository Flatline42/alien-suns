/**
 * Alien Suns system for Foundry VTT v14.
 * Entry point: registers data models, document classes, sheets and hooks.
 */
import CharacterData from "./data/character.mjs";
import SkillData from "./data/skill.mjs";
import TalentData from "./data/talent.mjs";
import {ArmorData, GearData, WeaponData} from "./data/gear.mjs";
import AlienSunActor from "./documents/actor.mjs";
import AlienSunActorSheet from "./sheets/actor-sheet.mjs";
import SkillSheet from "./sheets/skill-sheet.mjs";
import TalentSheet from "./sheets/talent-sheet.mjs";
import ContactData from "./data/contact.mjs";
import EnhancementData from "./data/enhancement.mjs";
import EnhancementSheet from "./sheets/enhancement-sheet.mjs";
import ContactSheet from "./sheets/contact-sheet.mjs";
import GearSheet from "./sheets/gear-sheet.mjs";
import {activateCardListeners} from "./rolls/roll-card.mjs";
import {registerSettings} from "./config/settings.mjs";
import {loadGear, loadSkills} from "./data/library.mjs";
import {addImportButton} from "./import/import-dialog.mjs";
import {addBugReportTool} from "./bug-report.mjs";

const {DocumentSheetConfig} = foundry.applications.apps;

Hooks.once("init", () => {
  console.log("Alien Sun | Initializing system");

  CONFIG.Actor.documentClass = AlienSunActor;
  CONFIG.Actor.dataModels = {character: CharacterData, npc: CharacterData};
  CONFIG.Item.dataModels = {skill: SkillData, talent: TalentData, weapon: WeaponData, armor: ArmorData, gear: GearData, contact: ContactData, enhancement: EnhancementData};

  DocumentSheetConfig.registerSheet(Actor, "alien-suns", AlienSunActorSheet, {
    types: ["character", "npc"], makeDefault: true, label: "ALIENSUN.Sheet.Character"
  });
  DocumentSheetConfig.registerSheet(Item, "alien-suns", SkillSheet, {
    types: ["skill"], makeDefault: true, label: "ALIENSUN.Sheet.Skill"
  });
  DocumentSheetConfig.registerSheet(Item, "alien-suns", TalentSheet, {
    types: ["talent"], makeDefault: true, label: "ALIENSUN.Sheet.Talent"
  });
  DocumentSheetConfig.registerSheet(Item, "alien-suns", GearSheet, {
    types: ["weapon", "armor", "gear"], makeDefault: true, label: "ALIENSUN.Sheet.Gear"
  });

  DocumentSheetConfig.registerSheet(Item, "alien-suns", EnhancementSheet, {
    types: ["enhancement"], makeDefault: true, label: "ALIENSUN.Sheet.Enhancement"
  });

  DocumentSheetConfig.registerSheet(Item, "alien-suns", ContactSheet, {
    types: ["contact"], makeDefault: true, label: "ALIENSUN.Sheet.Contact"
  });

  registerSettings();

  foundry.applications.handlebars.loadTemplates([
    "systems/alien-suns/templates/chat/roll-card.hbs",
    "systems/alien-suns/templates/dialog/roll-dialog.hbs"
  ]);
});

Hooks.once("ready", () => {
  loadSkills();
  loadGear();
  // World settings may not have been readable when actors were first prepared (Build depends on one).
  for ( const actor of game.actors ) actor.prepareData();
});

Hooks.on("renderChatMessageHTML", activateCardListeners);
Hooks.on("renderActorDirectory", addImportButton);
Hooks.on("getSceneControlButtons", addBugReportTool);
