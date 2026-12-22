import {ATTRIBUTES, STORED_ATTRIBUTES} from "../config/rules.mjs";
import {attributeDM, stressTier} from "../rolls/engine.mjs";

const {SchemaField, NumberField, StringField, HTMLField} = foundry.data.fields;

/**
 * Data model shared by Character and NPC actors.
 * Stored attributes hold the rolled `value`, an ongoing `mod` (injuries, augments) and, for the two spendable
 * attributes, `spent` points that stay depleted until XP restores them.
 * Derived attributes (Build, Awareness) and all DMs are computed in prepareDerivedData.
 */
export default class CharacterData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["ALIENSUN.Character"];

  /** @inheritDoc */
  static defineSchema() {
    const attributes = {};
    for ( const key of STORED_ATTRIBUTES ) {
      const fields = {
        value: new NumberField({required: true, nullable: false, integer: true, min: 0, initial: 50}),
        mod: new NumberField({required: true, nullable: false, integer: true, initial: 0})
      };
      if ( ATTRIBUTES[key].spendable ) {
        fields.spent = new NumberField({required: true, nullable: false, integer: true, min: 0, initial: 0});
      }
      attributes[key] = new SchemaField(fields);
    }
    return {
      attributes: new SchemaField(attributes),
      stress: new SchemaField({value: new NumberField({required: true, nullable: false, integer: true, min: 0, initial: 0})}),
      heat: new NumberField({required: true, nullable: false, integer: true, min: 0, initial: 0}),
      fame: new NumberField({required: true, nullable: false, integer: true, initial: 0}),
      bio: new SchemaField({
        vocation: new StringField(), homeworld: new StringField(), ethnicity: new StringField(),
        eyes: new StringField(), height: new StringField(), weight: new StringField(),
        hairColor: new StringField(), hairStyle: new StringField(), alias: new StringField()
      }),
      talent: new SchemaField({name: new StringField(), notes: new StringField()}),
      stressModifier: new SchemaField({name: new StringField(), notes: new StringField()}),
      notes: new HTMLField()
    };
  }

  /** @inheritDoc */
  prepareDerivedData() {
    const attrs = this.attributes;
    for ( const key of STORED_ATTRIBUTES ) {
      const a = attrs[key];
      a.active = Math.max(0, a.value + a.mod - (a.spent ?? 0));
    }
    // Rulebook: Build = (STR + STA) - AGIL. Awareness = average of Optical, Audio, Smell/Taste and Tactile.
    attrs.bld = {derived: true, active: Math.max(0, attrs.str.active + attrs.sta.active - attrs.agil.active)};
    attrs.aware = {
      derived: true,
      active: Math.round((attrs.opt.active + attrs.aud.active + attrs.st.active + attrs.tact.active) / 4)
    };
    for ( const key of Object.keys(ATTRIBUTES) ) {
      attrs[key].value ??= attrs[key].active;
      attrs[key].dm = attributeDM(attrs[key].active);
    }
    this.stressTier = stressTier(this.stress.value);
    // Phase 3 will derive pain from injuries. Until then it is always 0.
    this.pain = 0;
  }
}
