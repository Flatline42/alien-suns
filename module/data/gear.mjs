import {ARMOR_CLASS, CONDITIONS, DEFAULT_CONDITION, DEFAULT_QUALITY, LOCATIONS, QUALITIES, RANGE_BANDS} from "../config/rules.mjs";

const {ArrayField, BooleanField, HTMLField, NumberField, SchemaField, StringField} = foundry.data.fields;

const count = (initial = 0) => new NumberField({required: true, nullable: false, integer: true, min: 0, initial});
const amount = (initial = 0) => new NumberField({required: true, nullable: false, min: 0, initial});
const perLocation = () => new SchemaField(Object.fromEntries(LOCATIONS.map(key => [key, count()])));
const gauge = () => new SchemaField({value: count(), max: count()});
const classChoices = () => new StringField({required: true, blank: false, choices: Object.keys(ARMOR_CLASS), initial: "0"});

/**
 * What every piece of gear has: how much of it, how good it is (Quality, fixed at the making) and how worn it is
 * (Condition, which changes with use), what it weighs, and Uses (days of power, doses, sessions...) if it has them.
 */
export class GearData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["ALIENSUN.Gear"];

  /** @inheritDoc */
  static defineSchema() {
    return {
      quantity: count(1),
      quality: new StringField({required: true, blank: false, choices: QUALITIES.map(q => q.key), initial: DEFAULT_QUALITY}),
      condition: new StringField({required: true, blank: false, choices: CONDITIONS.map(c => c.key), initial: DEFAULT_CONDITION}),
      // Mass of one, in kilograms.
      mass: amount(),
      // What this one cost, and the catalogue's list price (0 when the catalogue gives none). The Quality and Condition set the price paid.
      price: amount(),
      list: amount(),
      category: new StringField(),
      // What colour it is, as the app writes it: "Blue, with stripes". Shown before the name.
      colour: new StringField(),
      size: new StringField(),
      availability: new StringField(),
      uses: gauge(),
      // Put away and not on the character's person: it weighs nothing and cannot be used. Armor uses `worn` instead.
      stored: new BooleanField({initial: false}),
      description: new HTMLField(),
      rules: new HTMLField()
    };
  }

  /** On the character: worn if it is armor, otherwise not put away. */
  get carried() {
    return this.parent.type === "armor" ? this.worn : !this.stored;
  }

  /** Mass of the whole stack. */
  get totalMass() {
    return this.mass * this.quantity;
  }
}

/** A weapon: a gun (with a magazine, ammunition and range modifiers) or a melee weapon (which can maybe be thrown). */
export class WeaponData extends GearData {
  /** @inheritDoc */
  static defineSchema() {
    return {
      ...super.defineSchema(),
      kind: new StringField({required: true, blank: false, choices: ["gun", "melee"], initial: "melee"}),
      class: classChoices(),
      damage: count(),
      // Skills it can be used with, best one the character has is used.
      skills: new ArrayField(new StringField()),
      // Melee: the kind of damage, and whether it can be thrown.
      damageType: new StringField(),
      thrown: new BooleanField({initial: false}),
      // Guns: the magazine, the ammunition it takes and has loaded, range modifiers (null: cannot be used at that range).
      magazine: gauge(),
      ammunition: new ArrayField(new StringField()),
      loaded: new StringField(),
      ranges: new ArrayField(new NumberField({required: true, nullable: true, integer: true, initial: null}), {
        initial: () => RANGE_BANDS.map(() => null)
      }),
      rateOfFire: count(),
      recoil: new StringField(),
      // Has Burst and Full-Auto fire as well as single shots.
      automatic: new BooleanField({initial: false})
    };
  }

  get isGun() {
    return this.kind === "gun";
  }
}

/**
 * Armor. `rating` is the Armor Rating (AR) at each location and `damage` the AR that has been lost there. Layers add up.
 * Thermal, Corrosive and Radiological protection is one figure for the whole suit, with a `reduced` amount for wear.
 */
export class ArmorData extends GearData {
  /** @inheritDoc */
  static defineSchema() {
    return {
      ...super.defineSchema(),
      class: classChoices(),
      rating: perLocation(),
      damage: perLocation(),
      bulk: count(),
      thermal: count(), corrosive: count(), radiological: count(),
      reduced: new SchemaField({thermal: count(), corrosive: count(), radiological: count()}),
      worn: new BooleanField({initial: false}),
      power: gauge(),
      air: gauge()
    };
  }
}
