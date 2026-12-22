import {ATTRIBUTES, SKILL_CATEGORIES, SKILL_MAX} from "../config/rules.mjs";

const {NumberField, StringField, BooleanField, HTMLField} = foundry.data.fields;

/** A skill, owned by an actor. The rating is `level` (a percentage); the linked attribute supplies the DM. */
export default class SkillData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["ALIENSUN.Skill"];

  /** @inheritDoc */
  static defineSchema() {
    return {
      category: new StringField({required: true, blank: false, choices: SKILL_CATEGORIES, initial: "physical"}),
      attribute: new StringField({required: true, blank: false, choices: Object.keys(ATTRIBUTES), initial: "str"}),
      level: new NumberField({required: true, nullable: false, integer: true, min: 0, max: SKILL_MAX, initial: 0}),
      combat: new BooleanField({initial: false}),
      /** Marked for improvement (usually because it was failed). Cleared when improvements are rolled. */
      marked: new BooleanField({initial: false}),
      description: new HTMLField()
    };
  }
}
