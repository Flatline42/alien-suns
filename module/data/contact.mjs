import {CONTACT_KINDS, CONTACT_STATES, NPC_ATTRIBUTES} from "../config/rules.mjs";

const {BooleanField, HTMLField, NumberField, SchemaField, StringField} = foundry.data.fields;

const text = () => new StringField({required: true, nullable: false, initial: ""});
const count = () => new NumberField({required: true, nullable: false, integer: true, min: 0, initial: 0});

/**
 * A Bond, Contact, Ally or Enemy. The item's name is the person's name.
 *
 * A Bond has a relationship, a place and a standing with a Score (how close the character is). The others have a
 * relationship, an affiliation ("Spacer", "Corporate") and a note. Either can have a short NPC block: who they are
 * and what they can do, as the app writes it.
 */
export default class ContactData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["ALIENSUN.Contact"];

  /** @inheritDoc */
  static defineSchema() {
    return {
      kind: new StringField({required: true, blank: false, choices: CONTACT_KINDS, initial: "Contact"}),
      // Who they are to the character: "A friend met through a common interest", "Owes you a favour".
      relationship: text(),
      // What they are part of: "Spacer", "Corporate", "Gambling ring".
      affiliation: text(),
      // Where they are now (Bonds).
      where: text(),
      // How close the character is, in a word and a number (Bonds).
      standing: text(),
      score: count(),
      // Where in the character's life they came from: "Family", "Life Events", a career.
      source: text(),
      // Half-brothers and half-sisters.
      half: new BooleanField({initial: false}),
      status: new StringField({required: true, blank: false, choices: CONTACT_STATES, initial: "Living"}),
      // When and how they were lost, and the character's age then.
      gone: new SchemaField({
        term: text(), age: count(), slept: count(), how: text()
      }),
      npc: new SchemaField({
        // Rolled details exist: the block is shown and kept up to date.
        rolled: new BooleanField({initial: false}),
        alias: text(), gender: text(), ethnicity: text(), trait: text(),
        age: count(), asOf: count(),
        career: text(), job: text(), rank: text(),
        attributes: new SchemaField(Object.fromEntries(NPC_ATTRIBUTES.map(key => [key, count()]))),
        skills: text()
      }),
      note: new HTMLField()
    };
  }
}
