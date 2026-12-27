/**
 * Groups for the gear catalogue. The lists carry no category of their own, so these are worked out from what an
 * entry is: its kind and damage type for weapons, its Class for armor and its name for other items.
 */

/** Every category, by item type, in the order the filter shows them. */
export const CATEGORIES = {
  weapon: ["blade", "blunt", "meleeTool", "pistol", "rifle", "automatic", "shotgun", "heavy"],
  armor: ["class1", "class2", "class3", "class4", "class5", "class6", "class7"],
  gear: ["comms", "medical", "kits", "field", "accessory", "property", "otherGear"]
};

const GEAR_RULES = [
  ["property", /\b(Lease|Land Grant|Allotment|Berth|Safehouse|Studio|Concession|Practice|Collection|Share|Stock|Claim|Voucher|Insurance|Association)\b/i],
  ["accessory", /\b(Belt|Chronometer|Hat|Sunglasses|Gloves|Jewelry|Scarf|Contact Lenses)\b/i],
  ["medical", /\b(First Aid|Medical|Trauma|Surgery|Back-Alley|Bandage|Defibrillator|Bone Brace|Transfusion|Autosuture|Toxicology|Med-Stasis|Tracker Tag|Injector|Antibiotic|Stimulant|Sedative|Anesthetic|Stabilizer|Antitoxin|Diagnostic Scanner)\b/i],
  ["comms", /\b(Handheld|Computer|Comms|Drone|Rig|Data|Flash Drive|Designator|Locator|Cover Identity)\b/i],
  ["field", /\b(Survival|Backpack|Tent|Sleeping|Rations|Raft|Tarpaulin|Lantern|Compass|Purifier|Generator|Recharger|Parachute|Climbing|Rebreather|Mask|Respirator|O2|Diving|Goggles|NVGs|Visor|Flood Light|Geiger|Grapnel|Hard Case|Net|Musical|Pressure Tent|Grav-Boots|Tether)\b/i],
  ["kits", /\bKit\b|Multi-Tool|Torch|Analyzer|Reader|Tracker|Restraints|Container/i]
];

/**
 * The category of a catalogue entry.
 * @param {"weapon"|"armor"|"gear"} type
 * @param {object} entry  An entry of weapons.json, armor.json or items.json.
 * @returns {string}  A key from CATEGORIES[type].
 */
export function categoryOf(type, entry) {
  if ( type === "armor" ) return `class${{I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7}[entry.cl] ?? 1}`;
  if ( type === "weapon" ) {
    if ( entry.k !== "gun" ) {
      if ( entry.type === "Blunt" ) return /Baton|Quarterstaff/i.test(entry.n) ? "blunt" : "meleeTool";
      if ( entry.type === "Thermal" || /Drill|Utility Knife/i.test(entry.n) ) return "meleeTool";
      return "blade";
    }
    if ( /RPG|Anti-Mech|Anti-M/i.test(entry.n) || /Marksman|Sniper|Large Game|Hvy Rifle/i.test(entry.n) ) return "heavy";
    if ( /Shotgun/i.test(entry.n) ) return "shotgun";
    if ( /PDW|ACR|Squad Automatic|Service Rifle/i.test(entry.n) ) return "automatic";
    if ( /Rifle|Carbine|Single Shot|Replica/i.test(entry.n) && !/Pistol|Revolver/i.test(entry.n) ) return "rifle";
    return "pistol";
  }
  for ( const [key, pattern] of GEAR_RULES ) if ( pattern.test(entry.n) ) return key;
  return "otherGear";
}
