import {ATTRIBUTE_GROUPS, ATTRIBUTES} from "../config/rules.mjs";
import {skillRating} from "../rolls/engine.mjs";

const {HandlebarsApplicationMixin} = foundry.applications.api;
const {ActorSheetV2} = foundry.applications.sheets;

/** The Character / NPC sheet. ApplicationV2 + Handlebars. */
export default class AlienSunActorSheet extends HandlebarsApplicationMixin(ActorSheetV2) {

  /** @inheritDoc */
  static DEFAULT_OPTIONS = {
    classes: ["alien-sun", "actor-sheet"],
    position: {width: 1120, height: 860},
    window: {resizable: true},
    form: {submitOnChange: true},
    actions: {
      rollAttribute: AlienSunActorSheet.#onRollAttribute,
      rollSkill: AlienSunActorSheet.#onRollSkill,
      addSkill: AlienSunActorSheet.#onAddSkill,
      editSkill: AlienSunActorSheet.#onEditSkill,
      deleteSkill: AlienSunActorSheet.#onDeleteSkill
    }
  };

  /** @inheritDoc */
  static PARTS = {
    sheet: {template: "systems/alien-sun/templates/actor/character-sheet.hbs", scrollable: [".sheet-body"]}
  };

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.document;
    const system = actor.system;
    const skills = actor.items.filter(i => i.type === "skill").sort((a, b) => a.name.localeCompare(b.name));

    context.system = system;
    context.groups = Object.entries(ATTRIBUTE_GROUPS).map(([group, keys]) => ({
      key: group,
      label: game.i18n.localize(`ALIENSUN.Group.${group}`),
      attributes: keys.map(key => {
        const a = system.attributes[key];
        return {
          key,
          abbr: ATTRIBUTES[key].abbr,
          label: game.i18n.localize(`ALIENSUN.Attribute.${key}`),
          derived: !!ATTRIBUTES[key].derived,
          spendable: !!ATTRIBUTES[key].spendable,
          value: a.value, mod: a.mod, spent: a.spent ?? 0, active: a.active, dm: a.dm,
          dmLabel: a.dm > 0 ? `+${a.dm}` : `${a.dm}`,
          changed: a.active !== a.value
        };
      }),
      skills: skills.filter(s => s.system.category === group).map(s => {
        const dm = system.attributes[s.system.attribute]?.dm ?? 0;
        return {
          id: s.id, name: s.name, img: s.img,
          attribute: ATTRIBUTES[s.system.attribute]?.abbr ?? "?",
          dm, dmLabel: dm > 0 ? `+${dm}` : `${dm}`,
          level: s.system.level,
          target: s.system.level + dm,
          rating: game.i18n.localize(`ALIENSUN.Rating.${skillRating(s.system.level)}`)
        };
      })
    }));
    context.stressLabel = game.i18n.localize(`ALIENSUN.StressTier.${system.stressTier.key}`);
    return context;
  }

  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    // Skill levels are embedded Item data, so they are saved individually rather than with the actor form.
    this.element.querySelectorAll("input[data-skill-level]").forEach(input => {
      input.addEventListener("change", async event => {
        event.stopPropagation();
        const item = this.document.items.get(input.dataset.skillLevel);
        const level = Math.max(0, Math.trunc(Number(input.value) || 0));
        await item?.update({"system.level": level});
      });
    });
  }

  /* -------------------------------------------- */
  /*  Actions                                     */
  /* -------------------------------------------- */

  /** Click an attribute to open the roll dialog. */
  static #onRollAttribute(event, target) {
    return this.document.rollAttribute(target.dataset.attribute);
  }

  /** Click a skill to open the roll dialog. */
  static #onRollSkill(event, target) {
    const skill = this.document.items.get(target.closest("[data-item-id]").dataset.itemId);
    return skill ? this.document.rollSkill(skill) : null;
  }

  /** Add a blank skill in the given category. */
  static async #onAddSkill(event, target) {
    const category = target.dataset.category;
    const [skill] = await this.document.createEmbeddedDocuments("Item", [{
      name: game.i18n.localize("ALIENSUN.Skill.New"), type: "skill", img: "icons/svg/d20-grey.svg",
      system: {category}
    }]);
    skill?.sheet.render({force: true});
  }

  static #onEditSkill(event, target) {
    this.document.items.get(target.closest("[data-item-id]").dataset.itemId)?.sheet.render({force: true});
  }

  static async #onDeleteSkill(event, target) {
    const item = this.document.items.get(target.closest("[data-item-id]").dataset.itemId);
    if ( !item ) return;
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: {title: game.i18n.format("DOCUMENT.Delete", {type: game.i18n.localize("TYPES.Item.skill")})},
      content: `<p>${game.i18n.format("ALIENSUN.Skill.ConfirmDelete", {name: item.name})}</p>`
    });
    if ( confirmed ) await item.delete();
  }
}
