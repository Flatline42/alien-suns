import {ATTRIBUTES, SKILL_MAX, SOCIAL_SKILL_CATEGORIES} from "../config/rules.mjs";

const {ArrayField, NumberField, StringField, BooleanField, HTMLField} = foundry.data.fields;

/**
 * A skill, owned by an actor. The rating is `level` (a percentage). `attribute` is the attribute it is rolled with and
 * is one of `attributes`, the choices the skill list gives. It supplies the DM, and is the attribute that can be
 * spent first. `category` is from the skill list (Academic, Melee, Social...).
 */
export default class SkillData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["ALIENSUN.Skill"];

  /** @inheritDoc */
  static defineSchema() {
    const attributeKey = () => new StringField({required: true, blank: false, choices: Object.keys(ATTRIBUTES), initial: "str"});
    return {
      category: new StringField({required: true, blank: true, initial: ""}),
      attributes: new ArrayField(attributeKey()),
      attribute: attributeKey(),
      /** What the skill is for, for skills that are taken for a language, a place, a type of ship and so on. */
      focus: new StringField(),
      level: new NumberField({required: true, nullable: false, integer: true, min: 0, max: SKILL_MAX, initial: 0}),
      /** Marked for improvement (usually because it was failed). Cleared when improvements are rolled. */
      marked: new BooleanField({initial: false}),
      description: new HTMLField(),
      rules: new HTMLField()
    };
  }

  /** Conviction may be spent on Social skills. */
  get social() {
    return SOCIAL_SKILL_CATEGORIES.includes(this.category);
  }

  /** The attributes this skill can be rolled with: the listed choices, or any if none are listed. */
  get attributeChoices() {
    return this.attributes.length ? this.attributes : Object.keys(ATTRIBUTES);
  }
}
