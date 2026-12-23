import {ATTRIBUTE_GROUPS, ATTRIBUTES, SKILL_MAX} from "../config/rules.mjs";
import {skillRating} from "../rolls/engine.mjs";

const {HandlebarsApplicationMixin} = foundry.applications.api;
const {ActorSheetV2} = foundry.applications.sheets;

/** The Character / NPC sheet. ApplicationV2 + Handlebars. */
export default class AlienSunActorSheet extends HandlebarsApplicationMixin(ActorSheetV2) {

  /** @inheritDoc */
  static DEFAULT_OPTIONS = {
    classes: ["alien-suns", "actor-sheet"],
    position: {width: 1310, height: 850},
    window: {resizable: true},
    form: {submitOnChange: true},
    actions: {
      rollAttribute: AlienSunActorSheet.#onRollAttribute,
      rollSkill: AlienSunActorSheet.#onRollSkill,
      addSkill: AlienSunActorSheet.#onAddSkill,
      editSkill: AlienSunActorSheet.#onEditSkill,
      toggleDeleteMode: AlienSunActorSheet.#onToggleDeleteMode,
      confirmDelete: AlienSunActorSheet.#onConfirmDelete,
      rollAdvancement: AlienSunActorSheet.#onRollAdvancement,
      rollRecovery: AlienSunActorSheet.#onRollRecovery
    }
  };

  /** Skill categories (columns) currently in delete mode. View state only, not saved. */
  #deleteMode = new Set();

  /** @inheritDoc */
  static PARTS = {
    sheet: {template: "systems/alien-suns/templates/actor/character-sheet.hbs", scrollable: [".sheet-body"]}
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
          value: a.value, mod: a.mod, spent: a.spent ?? 0, active: a.active, dm: a.dm,
          dmLabel: a.dm > 0 ? `+${a.dm}` : `${a.dm}`,
          changed: a.active !== a.value
        };
      }),
      deleteMode: this.#deleteMode.has(group),
      skills: skills.filter(s => s.system.category === group).map(s => {
        const dm = system.attributes[s.system.attribute]?.dm ?? 0;
        return {
          id: s.id, name: s.name, img: s.img,
          attribute: ATTRIBUTES[s.system.attribute]?.abbr ?? "?",
          dm, dmLabel: dm > 0 ? `+${dm}` : `${dm}`,
          level: s.system.level,
          marked: s.system.marked,
          target: s.system.level + dm,
          rating: game.i18n.localize(`ALIENSUN.Rating.${skillRating(s.system.level)}`)
        };
      })
    }));
    context.markedCount = skills.filter(s => s.system.marked).length;
    context.depletedCount = actor.depletedAttributes.length;
    context.stressLabel = game.i18n.localize(`ALIENSUN.StressTier.${system.stressTier.key}`);
    return context;
  }

  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    // Skill level and the improvement mark are embedded Item data, so they are saved individually.
    this.element.querySelectorAll("input[data-skill-level]").forEach(input => {
      input.addEventListener("change", async event => {
        event.stopPropagation();
        const item = this.document.items.get(input.dataset.skillLevel);
        const level = Math.max(0, Math.min(SKILL_MAX, Math.trunc(Number(input.value) || 0)));
        await item?.update({"system.level": level});
      });
    });
    this.element.querySelectorAll("input[data-skill-mark]").forEach(input => {
      input.addEventListener("change", async event => {
        event.stopPropagation();
        await this.document.items.get(input.dataset.skillMark)?.update({"system.marked": input.checked});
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

  /** Show or hide the delete checkboxes for one column. */
  static #onToggleDeleteMode(event, target) {
    const category = target.dataset.category;
    if ( this.#deleteMode.has(category) ) this.#deleteMode.delete(category);
    else this.#deleteMode.add(category);
    return this.render();
  }

  /** Delete every ticked skill in a column, after one confirmation. */
  static async #onConfirmDelete(event, target) {
    const category = target.dataset.category;
    const ids = Array.from(this.element.querySelectorAll(`[data-delete-category="${category}"] input[data-delete-select]:checked`))
      .map(input => input.dataset.deleteSelect);
    if ( !ids.length ) return ui.notifications.warn(game.i18n.localize("ALIENSUN.Skill.NoneSelected"));
    const names = ids.map(id => this.document.items.get(id)?.name).filter(Boolean);
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: {title: game.i18n.localize("ALIENSUN.Skill.DeleteTitle")},
      content: `<p>${game.i18n.format("ALIENSUN.Skill.ConfirmDeleteMany", {count: names.length})}</p><ul>${names.map(n => `<li>${foundry.utils.escapeHTML(n)}</li>`).join("")}</ul>`
    });
    if ( !confirmed ) return;
    this.#deleteMode.delete(category);
    await this.document.deleteEmbeddedDocuments("Item", ids);
  }

  /** Roll improvement for all marked skills. */
  static #onRollAdvancement() {
    return this.document.rollSkillAdvancement();
  }

  /** Roll recovery for all depleted attributes. */
  static #onRollRecovery() {
    return this.document.rollAttributeRecovery();
  }
}
