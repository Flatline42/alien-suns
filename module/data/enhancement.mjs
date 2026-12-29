import {CONDITIONS, DEFAULT_CONDITION, DEFAULT_QUALITY, QUALITIES} from "../config/rules.mjs";

const {ArrayField, BooleanField, HTMLField, NumberField, SchemaField, StringField} = foundry.data.fields;

const count = (initial = 0) => new NumberField({required: true, nullable: false, integer: true, min: 0, initial});

/**
 * An Enhancement a character has: cybernetics, an augment, a bio-sculpt, gene therapy or an alien graft. The kinds and
 * what they do are in data/reference/enh.json (the list) and module/rules/enh-effects.mjs (what each gives). The
 * character's Attributes, limb Hit Points and Empathy follow from the ones that work (see module/data/character.mjs).
 */
export default class EnhancementData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["ALIENSUN.Enhancement"];

  /** @inheritDoc */
  static defineSchema() {
    return {
      // Its name in the Enhancement list; empty for one the player wrote themselves.
      enhancement: new StringField(),
      // HW, WW, AUG, BIO, GT or AGGP (see ENHANCEMENT_TYPES). Empty for a custom one, which gives no bonuses.
      kind: new StringField(),
      group: new StringField({initial: "Physical"}),
      quality: new StringField({required: true, blank: false, choices: QUALITIES.map(q => q.key), initial: DEFAULT_QUALITY}),
      condition: new StringField({required: true, blank: false, choices: CONDITIONS.map(c => c.key), initial: DEFAULT_CONDITION}),
      // Switched off, taken off, or an augment not being taken: it does nothing.
      active: new BooleanField({initial: true}),
      // The side or kind chosen when it was fitted ("Right", "Thermal").
      choice: new StringField(),
      // For the ones that sharpen the best skills: which skills.
      skills: new ArrayField(new StringField()),
      // The Empathy it cost, in total.
      empathy: count(),
      // It replaced a part lost before play began: it gives no Attribute bonus.
      rebuilt: new BooleanField({initial: false}),
      // The rolled adjustment of a Kludged part.
      kludge: new NumberField({required: true, nullable: false, integer: true, min: -17, max: 10, initial: 0}),
      uses: new SchemaField({value: count(), max: count()}),
      look: new StringField(),
      note: new StringField(),
      typeLabel: new StringField(),
      description: new HTMLField(),
      rules: new HTMLField()
    };
  }
}
