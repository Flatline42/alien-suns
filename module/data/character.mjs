import {APP_CONDITIONS, APP_QUALITIES, ATTRIBUTE_NAMES, ATTRIBUTES, CONDITIONS, LOCATIONS, QUALITIES, STORED_ATTRIBUTES, STRESS_MAX} from "../config/rules.mjs";
import {CLOTHING_FEEL, FAME_DESCRIPTORS, HEALTH_DESCRIPTORS, HEAT_DESCRIPTORS, INFAMY_DESCRIPTORS} from "../config/descriptors.mjs";
import {buildFormula} from "../config/settings.mjs";
import {attributeDM, stressTier} from "../rolls/engine.mjs";
import {armorState, carriedMass} from "../rules/gear.mjs";
import {enhancementBonus, limbHitPoints} from "../rules/enh.mjs";
import {bleedStage, bodyState, buildValue, derivedStats, describeAttribute, healthMax, rung} from "../rules/body.mjs";

const {ArrayField, SchemaField, NumberField, StringField, TypedObjectField} = foundry.data.fields;

/**
 * Data model shared by Character and NPC actors.
 * Stored attributes hold the rolled `value`, an ongoing `mod` (injuries, augments) and `spent` points that stay
 * depleted until recovered.
 * Derived attributes (Build, Awareness) and all DMs are computed in prepareDerivedData.
 */
export default class CharacterData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["ALIENSUN.Character"];

  /** @inheritDoc */
  static defineSchema() {
    const attributes = {};
    for ( const key of STORED_ATTRIBUTES ) {
      attributes[key] = new SchemaField({
        value: new NumberField({required: true, nullable: false, integer: true, min: 0, initial: 50}),
        mod: new NumberField({required: true, nullable: false, integer: true, initial: 0}),
        // Points spent as a "Hail Mary" DM. Depleted until recovered. Any attribute can be spent.
        spent: new NumberField({required: true, nullable: false, integer: true, min: 0, initial: 0}),
        // The running sum of recovery rolls toward the spent points. Once it passes them the attribute is restored.
        regained: new NumberField({required: true, nullable: false, integer: true, min: 0, initial: 0})
      });
    }
    const perLocation = () => new SchemaField(Object.fromEntries(LOCATIONS.map(key => [key, new NumberField({
      required: true, nullable: false, integer: true, min: 0, initial: 0
    })])));
    const count = () => new NumberField({required: true, nullable: false, integer: true, min: 0, initial: 0});
    return {
      attributes: new SchemaField(attributes),
      // Hit points lost at each location. Pain comes from these.
      damage: perLocation(),
      // Health: lost for good (reduces the maximum) and lost for now.
      health: new SchemaField({loss: count(), damage: count()}),
      // Bleeding: Bleed Boxes filled (of 16), the Bleed N at each location, and the rounds left at each.
      bleed: new SchemaField({boxes: count(), rate: perLocation(), rounds: perLocation()}),
      // Rounds in reserve, by the name of the ammunition (a list, because the names can contain dots).
      ammo: new ArrayField(new SchemaField({
        type: new StringField({required: true, blank: false}),
        rounds: new NumberField({required: true, nullable: false, integer: true, min: 0, initial: 0})
      })),
      stress: new SchemaField({value: new NumberField({required: true, nullable: false, integer: true, min: 0, max: STRESS_MAX, initial: 0})}),
      // What stress has done: Conditions and Addictions, the triggers the character is hardened to, and how many times
      // each trigger has been saved against (three saves and it can no longer hurt more than the lowest amount).
      conditions: new ArrayField(new SchemaField({
        name: new StringField({required: true, blank: false}),
        form: new StringField({required: true, choices: ["Minor", "Serious"], initial: "Serious"}),
        effect: new StringField()
      })),
      addictions: new ArrayField(new SchemaField({
        name: new StringField({required: true, blank: false}),
        cat: new NumberField({required: true, nullable: false, integer: true, min: 1, initial: 1}),
        cap: new NumberField({required: true, nullable: false, integer: true, min: 1, initial: 5}),
        potency: new StringField(), withdrawal: new StringField(), cost: new StringField()
      })),
      hardened: new ArrayField(new StringField({blank: false})),
      saves: new ArrayField(new SchemaField({
        trigger: new StringField({required: true, blank: false}),
        count: new NumberField({required: true, nullable: false, integer: true, min: 0, initial: 0})
      })),
      heat: new NumberField({required: true, nullable: false, integer: true, min: 0, initial: 0}),
      fame: new NumberField({required: true, nullable: false, integer: true, initial: 0}),
      bio: new SchemaField({
        vocation: new StringField(), homeworld: new StringField(), ethnicity: new StringField(),
        eyes: new StringField(), height: new StringField(), weight: new StringField(),
        hairColor: new StringField(), hairStyle: new StringField(), alias: new StringField(), gender: new StringField(),
        origin: new StringField(), appearance: new StringField(),
        // Where the character came from and the careers served, as text.
        serviceRecord: new StringField(),
        age: new NumberField({required: true, nullable: false, integer: true, min: 0, initial: 0})
      }),
      // The three Personality Traits (Primary, Secondary, Tertiary): the name and what it does.
      traits: new ArrayField(new SchemaField({n: new StringField(), t: new StringField()})),
      stressModifier: new SchemaField({name: new StringField(), notes: new StringField()}),
      // Money: what is held in each currency (by the currency's key), what is owed, and the list of income and
      // expenses behind it (newest first). See module/rules/ledger.mjs.
      money: new SchemaField({
        balances: new TypedObjectField(new NumberField({required: true, nullable: false, initial: 0})),
        debt: new NumberField({required: true, nullable: false, min: 0, initial: 0}),
        entries: new ArrayField(new SchemaField({
          id: new StringField({required: true, blank: false}),
          date: new StringField(), what: new StringField(), cat: new StringField(),
          dir: new StringField({required: true, choices: ["in", "out"], initial: "out"}),
          amount: new NumberField({required: true, nullable: false, min: 0, initial: 0}),
          cur: new StringField({required: true, blank: false, initial: "cr"})
        }))
      }),
      // The life story: one entry for the origins and one for each career, term and Mustering Out, in the order they
      // happened (see module/chargen/builder.mjs). Read-only on the sheet.
      lifepath: new ArrayField(new SchemaField({
        title: new StringField(), age: new StringField(), rank: new StringField(), story: new StringField(),
        lines: new ArrayField(new StringField())
      })),
      // The in-game date, used to date new ledger entries.
      date: new StringField(),
      notes: new StringField()
    };
  }

  /**
   * What this character's Enhancements add: Attribute bonuses (by the Attribute's name) and the Hit Points of replaced
   * limbs (by hit location). Only the ones that work count; see module/rules/enh.mjs.
   */
  #enhancements() {
    const items = (this.parent?.items ?? []).filter(i => i.type === "enhancement" && i.system.enhancement);
    if ( !items.length ) return {bonus: {}, limbs: {}};
    // The list the rules read: each Enhancement's name and kind, with each one the character has as the app writes it.
    const list = [...new Map(items.map(i => [i.system.enhancement, {n: i.system.enhancement, t: i.system.kind}])).values()];
    const attr = Object.fromEntries(STORED_ATTRIBUTES.map(key => [ATTRIBUTE_NAMES[key], this.attributes[key].natural]));
    const mods = items.map(i => {
      const s = i.system;
      return {
        id: i.id, e: s.enhancement, n: i.name, q: APP_QUALITIES[QUALITIES.findIndex(q => q.key === s.quality)] ?? "Standard",
        c: APP_CONDITIONS[CONDITIONS.findIndex(c => c.key === s.condition)] ?? "New", on: s.active, o: s.choice, rb: s.rebuilt, k: s.kludge
      };
    });
    const ch = {attr, mods};
    return {bonus: enhancementBonus(ch, list), limbs: limbHitPoints(ch, list)};
  }

  /** @inheritDoc */
  prepareDerivedData() {
    const attrs = this.attributes;
    for ( const key of STORED_ATTRIBUTES ) {
      const a = attrs[key];
      a.natural = Math.max(0, a.value + a.mod - a.spent);
    }
    // Enhancements raise the score itself. The natural score (without them) sets Build, Health, Hit Points and Empathy's limits.
    const {bonus, limbs} = this.#enhancements();
    for ( const key of STORED_ATTRIBUTES ) {
      const a = attrs[key];
      a.bonus = bonus[ATTRIBUTE_NAMES[key]] || 0;
      a.active = Math.max(0, a.natural + a.bonus);
    }
    // Build comes from the four physical attributes by the formula the GM chose. Awareness is the average of the senses.
    attrs.bld = {
      derived: true,
      active: Math.max(0, buildValue({
        str: attrs.str.natural, sta: attrs.sta.natural, dex: attrs.dex.natural, agil: attrs.agil.natural
      }, buildFormula()))
    };
    attrs.aware = {
      derived: true,
      active: Math.round((attrs.opt.active + attrs.aud.active + attrs.st.active + attrs.tact.active) / 4)
    };
    for ( const key of Object.keys(ATTRIBUTES) ) {
      attrs[key].value ??= attrs[key].active;
      attrs[key].dm = attributeDM(attrs[key].active);
      attrs[key].descriptor = describeAttribute(key, attrs[key].active);
    }
    this.stressTier = stressTier(this.stress.value);

    // The body: hit location HP and pain, Health, bleeding, and the figures worked out from attributes.
    this.build = attrs.bld.active;
    this.body = bodyState(this.build, LOCATIONS.map(key => this.damage[key]), limbs);
    this.pain = this.body.pain;
    const max = healthMax(attrs.str.natural, attrs.sta.natural, this.health.loss);
    const value = max - this.health.damage;
    this.healthState = {max, value, descriptor: rung(HEALTH_DESCRIPTORS, 100 * value / max)};
    this.bleedStage = bleedStage(this.bleed.boxes);
    // What is worn and carried: armor layers, Bulk and load feed Action Points.
    this.armor = armorState(this.parent.items.filter(i => i.type === "armor" && i.system.worn).map(armorPiece));
    this.load = carriedMass(this.parent.items.filter(i => ["weapon", "armor", "gear"].includes(i.type)).map(i => ({
      armor: i.type === "armor", worn: i.system.worn, stored: i.system.stored, mass: i.system.mass, quantity: i.system.quantity
    })));
    this.derived = derivedStats({
      str: attrs.str.active, sta: attrs.sta.active, agil: attrs.agil.active, conv: attrs.conv.active, emp: attrs.emp.active,
      bulk: this.armor.bulk, load: this.load
    });
    // Bonds follow the natural Empathy, not what an Enhancement adds.
    this.derived.bonds = Math.floor(attrs.emp.natural / 10);
    this.clothingFeel = rung(CLOTHING_FEEL, this.armor.bulk);
    this.heatDescriptor = rung(HEAT_DESCRIPTORS, this.heat);
    this.fameDescriptor = this.fame < 0 ? rung(INFAMY_DESCRIPTORS, -this.fame) : rung(FAME_DESCRIPTORS, this.fame);
  }
}

/** An armor item in the shape the gear rules read. */
function armorPiece(item) {
  const s = item.system;
  return {
    class: s.class, bulk: s.bulk, ar: LOCATIONS.map(key => s.rating[key]), damage: LOCATIONS.map(key => s.damage[key]),
    th: s.thermal, co: s.corrosive, ra: s.radiological,
    reduced: {th: s.reduced.thermal, co: s.reduced.corrosive, ra: s.reduced.radiological}
  };
}
