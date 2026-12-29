import {ATTRIBUTES, SKILL_MAX} from "../config/rules.mjs";

const {ArrayField, BooleanField, HTMLField, NumberField, SchemaField, StringField} = foundry.data.fields;

/**
 * A talent, owned by an actor. A career gives one at 25% with an Industry Perk, and it grows with each term served.
 * It is rolled like a skill: its `level` is the rating and `attribute` supplies the DM. The description, milestones and
 * perk text come from the talent list (data/reference/talents.json) when the item is made, and can be edited.
 */
export default class TalentData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["ALIENSUN.Talent"];

  /** @inheritDoc */
  static defineSchema() {
    return {
      level: new NumberField({required: true, nullable: false, integer: true, min: 0, max: SKILL_MAX, initial: 25}),
      /** Marked for improvement (usually because it was failed). Cleared when improvements are rolled. */
      marked: new BooleanField({initial: false}),
      attribute: new StringField({required: true, blank: false, choices: Object.keys(ATTRIBUTES), initial: "emp"}),
      /** The career that gave the talent, and its key in the talent list. */
      career: new StringField(),
      key: new StringField(),
      /** Whether the Industry Perk is still held. It is lost on leaving the career (the talent is then an Enhanced Skill). */
      perk: new BooleanField({initial: true}),
      perkName: new StringField(),
      /** A perk that is kept whatever career comes next. */
      lifelong: new BooleanField({initial: false}),
      description: new HTMLField(),
      /** What the talent allows at each level: `{at: 25, text: "Suited Up: ..."}`. */
      milestones: new ArrayField(new SchemaField({
        at: new NumberField({required: true, nullable: false, integer: true, min: 0, max: SKILL_MAX, initial: 25}),
        text: new StringField()
      })),
      perkText: new HTMLField()
    };
  }

  /** Conviction may be spent on a talent rolled with a Social attribute, as for Social skills. */
  get social() {
    return ATTRIBUTES[this.attribute]?.group === "social";
  }
}
