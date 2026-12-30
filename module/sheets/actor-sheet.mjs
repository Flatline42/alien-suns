import {ATTRIBUTE_GROUPS, ATTRIBUTE_KEYS, ATTRIBUTES, BLEED_BOXES, CONDITIONS, LOCATIONS, SKILL_MAX} from "../config/rules.mjs";
import {bleedStage} from "../rules/body.mjs";
import {itemLabel} from "../rules/gear.mjs";
import {skillRating} from "../rolls/engine.mjs";
import {enhancementItemData, gearItemData, skillItemData} from "../data/library.mjs";
import {pickSkills} from "./skill-picker.mjs";
import {ShopState, newColour, purchase, setRow, shopView} from "./shopping.mjs";
import {pickEnhancement, rollEmpathyLoss} from "./enhancement-picker.mjs";
import {loadReference, talentItemData} from "../data/library.mjs";
import {currencies} from "../config/currency-settings.mjs";
import {CONTACT_KINDS} from "../config/rules.mjs";
import {balance, convert, currency, EXCHANGE, CORRECTION, EXPENSES, INCOME, money, opening, signed, total, worth} from "../rules/ledger.mjs";

/**
 * A short code for the head of the Personnel File, such as "4F2A-91C7". It is worked out from the actor's id, so the
 * same character always has the same one. It is decoration only.
 */
function fileTag(id = "") {
  let hash = 2166136261;
  for ( const char of id ) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  const hex = hash.toString(16).toUpperCase().padStart(8, "0");
  return `${hex.slice(0, 4)}-${hex.slice(4)}`;
}

/** The three Personality Traits, in order. */
const TRAIT_ROWS = ["Primary", "Secondary", "Tertiary"];

const {HandlebarsApplicationMixin} = foundry.applications.api;
const {ActorSheetV2} = foundry.applications.sheets;

/** The Character / NPC sheet. ApplicationV2 + Handlebars. */
/**
 * A Condition as boxes, like Hit Points for an item: Mint is a full row of ten, and each Condition Level lost empties
 * one. Ruined has none left.
 */
function conditionBoxes(condition) {
  const index = CONDITIONS.findIndex(c => c.key === condition);
  const total = CONDITIONS.length - 1;
  const left = index < 0 ? 0 : total - index;
  return {
    conditionLabel: game.i18n.localize(`ALIENSUN.Condition.${condition}`), conditionLeft: left, conditionTotal: total,
    conditionBoxes: Array.from({length: total}, (_, i) => ({
      n: i + 1, full: i < left, label: game.i18n.localize(`ALIENSUN.Condition.${CONDITIONS[total - 1 - i].key}`)
    }))
  };
}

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
      rollRecovery: AlienSunActorSheet.#onRollRecovery,
      rollBleed: AlienSunActorSheet.#onRollBleed,
      addGear: AlienSunActorSheet.#onAddGear,
      addCustomGear: AlienSunActorSheet.#onAddCustomGear,
      shopCategory: AlienSunActorSheet.#onShopCategory,
      shopKind: AlienSunActorSheet.#onShopKind,
      shopBuy: AlienSunActorSheet.#onShopBuy,
      shopColour: AlienSunActorSheet.#onShopColour,
      shopRoll: AlienSunActorSheet.#onShopRoll,
      addEnhancement: AlienSunActorSheet.#onAddEnhancement,
      editGear: AlienSunActorSheet.#onEditGear,
      deleteGear: AlienSunActorSheet.#onDeleteGear,
      mendArmor: AlienSunActorSheet.#onMendArmor,
      attack: AlienSunActorSheet.#onAttack,
      attackUnarmed: AlienSunActorSheet.#onAttackUnarmed,
      reloadWeapon: AlienSunActorSheet.#onReload,
      takeHit: AlienSunActorSheet.#onTakeHit,
      rollSave: AlienSunActorSheet.#onRollSave,
      addHardened: AlienSunActorSheet.#onAddHardened,
      removeMind: AlienSunActorSheet.#onRemoveMind,
      addEntry: AlienSunActorSheet.#onAddEntry,
      removeEntry: AlienSunActorSheet.#onRemoveEntry,
      exchangeMoney: AlienSunActorSheet.#onExchange,
      rollExchangeFee: AlienSunActorSheet.#onRollFee,
      setCondition: AlienSunActorSheet.#onSetCondition,
      addPerson: AlienSunActorSheet.#onAddPerson,
      editPerson: AlienSunActorSheet.#onEditPerson,
      deletePerson: AlienSunActorSheet.#onDeletePerson,
      continueBuilding: AlienSunActorSheet.#onContinueBuilding,
      showTab: AlienSunActorSheet.#onShowTab,
      rollTalent: AlienSunActorSheet.#onRollTalent,
      addTalent: AlienSunActorSheet.#onAddTalent,
      deleteTalent: AlienSunActorSheet.#onDeleteTalent
    }
  };

  /** Skill categories (columns) currently in delete mode. View state only, not saved. */
  #deleteMode = new Set();

  /** The tab shown: `sheet`, `dossier`, `history` or `shopping`. View state only, not saved. */
  #tab = "sheet";

  /** The Shopping tab's category, currency and what is typed on each line. View state only, not saved. */
  #shop = new ShopState();

  /** @inheritDoc */
  static PARTS = {
    sheet: {template: "systems/alien-suns/templates/actor/character-sheet.hbs", scrollable: [".sheet-body"]}
  };

  /** A character still being built in the step-by-step builder cannot be edited by hand. */
  get isEditable() {
    return super.isEditable && !this.document.getFlag("alien-suns", "building");
  }

  /** Show another tab of the sheet. */
  static #onShowTab(event, target) {
    this.#tab = target.dataset.tab;
    return this.render();
  }

  /** Open the builder to carry on with this character. */
  static async #onContinueBuilding() {
    const builder = (await import("../chargen/builder.mjs")).default;
    return builder.resume(this.document);
  }

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.document;
    context.building = !!actor.getFlag("alien-suns", "building");
    // Shopping is for a character that is finished and can be edited by the person looking at it.
    const shopping = this.isEditable;
    if ( this.#tab === "shopping" && !shopping ) this.#tab = "sheet";
    context.tab = this.#tab;
    context.tabs = [["sheet", "ALIENSUN.Tab.Sheet"], ["dossier", "ALIENSUN.Tab.Dossier"], ["history", "ALIENSUN.Tab.History"], ...(shopping ? [["shopping", "ALIENSUN.Tab.Shopping"]] : [])]
      .map(([key, label]) => ({key, label, active: key === this.#tab}));
    if ( this.#tab === "shopping" ) context.shop = await shopView(actor, this.#shop);
    const system = actor.system;
    context.lifepath = system.lifepath.map(e => ({title: e.title, age: e.age, rank: e.rank, story: e.story, lines: e.lines}));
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
          value: a.value, mod: a.mod, spent: a.spent ?? 0, active: a.active, dm: a.dm, descriptor: a.descriptor,
          dmLabel: a.dm > 0 ? `+${a.dm}` : `${a.dm}`,
          changed: a.active !== a.value
        };
      }),
      deleteMode: this.#deleteMode.has(group),
      skills: skills.filter(s => ATTRIBUTES[s.system.attribute]?.group === group).map(s => {
        const dm = system.attributes[s.system.attribute]?.dm ?? 0;
        return {
          id: s.id, name: s.system.focus ? `${s.name} (${s.system.focus})` : s.name, img: s.img,
          attribute: ATTRIBUTES[s.system.attribute]?.abbr ?? "?",
          dm, dmLabel: dm > 0 ? `+${dm}` : `${dm}`,
          level: s.system.level,
          marked: s.system.marked,
          target: s.system.level + dm,
          rating: game.i18n.localize(`ALIENSUN.Rating.${skillRating(s.system.level)}`)
        };
      })
    }));
    // Talents are improved with the skills, so a failed talent roll counts too.
    context.markedCount = actor.items.filter(i => ["skill", "talent"].includes(i.type) && i.system.marked).length;
    context.depletedCount = actor.depletedAttributes.length;
    context.fileTag = fileTag(actor.id ?? "");
    context.talents = this.#talentRows(system);
    context.traits = Array.from({length: TRAIT_ROWS.length}, (_, i) => ({
      index: i, label: `ALIENSUN.Dossier.${TRAIT_ROWS[i]}`, name: system.traits[i]?.n ?? "", text: system.traits[i]?.t ?? ""
    }));
    context.stressLabel = game.i18n.localize(`ALIENSUN.StressTier.${system.stressTier.key}`);
    context.heatDescriptor = system.heatDescriptor;
    context.fameDescriptor = system.fameDescriptor;

    // The body panel.
    const loc = key => game.i18n.localize(`ALIENSUN.Location.${key}`);
    context.locations = system.body.locations.map(l => ({
      ...l, label: loc(l.key), pain: game.i18n.localize(`ALIENSUN.Pain.${l.painKey}`),
      painClass: `pain-${l.painCategory}`, rate: system.bleed.rate[l.key], rounds: system.bleed.rounds[l.key]
    }));
    context.derived = system.derived;
    context.carryLabel = Math.round(system.derived.carry * 10) / 10;
    context.healthState = system.healthState;
    context.bleedBoxes = Array.from({length: BLEED_BOXES}, (_, i) => ({
      filled: i < system.bleed.boxes, stage: bleedStage(i + 1)
    }));
    context.bleedStageLabel = system.bleedStage ? game.i18n.localize(`ALIENSUN.Body.Stage.${system.bleedStage}`) : "";
    context.bleeding = LOCATIONS.some(key => system.bleed.rate[key] > 0);
    context.locations.forEach((l, i) => { l.armor = system.armor.ar[i]; l.armorLost = system.armor.damaged[i]; });

    // Stress: Conditions, Addictions, what the character is hardened to and the saves counted toward tolerance.
    context.mind = {
      conditions: system.conditions.map((c, index) => ({index, ...c, formLabel: game.i18n.localize(`ALIENSUN.Stress.Form_${c.form}`)})),
      addictions: system.addictions.map((a, index) => ({index, ...a})),
      hardened: system.hardened.map((name, index) => ({index, name})),
      saves: system.saves.filter(x => x.count).map(x => ({trigger: x.trigger, count: Math.min(x.count, 3)}))
    };
    context.hasMind = Object.values(context.mind).some(list => list.length);

    // Gear: weapons, armor and everything else, with what is worn and carried.
    const gearOf = type => actor.items.filter(i => i.type === type).sort((a, b) => a.name.localeCompare(b.name)).map(i => this.#gearRow(i));
    context.enhancements = actor.items.filter(i => i.type === "enhancement").sort((a, b) => a.name.localeCompare(b.name)).map(i => {
      const s = i.system;
      return {
        id: i.id, name: `${i.name}${s.choice ? ` (${s.choice})` : ""}`, active: s.active,
        type: s.kind ? game.i18n.localize(`ALIENSUN.Enhancement.Type_${s.kind}`) : s.typeLabel || game.i18n.localize("ALIENSUN.Enhancement.Custom"),
        quality: game.i18n.localize(`ALIENSUN.Quality.${s.quality}`), condition: game.i18n.localize(`ALIENSUN.Condition.${s.condition}`),
        empathy: s.empathy || "", rebuilt: s.rebuilt
      };
    });
    context.gearGroups = [["weapon", "Weapons"], ["armor", "Armor"], ["gear", "Items"]]
      .map(([type, label]) => ({type, title: `ALIENSUN.Gear.${label}`, rows: gearOf(type)}))
      .filter(group => group.rows.length);
    context.conditionChoices = CONDITIONS.map(c => ({key: c.key, label: game.i18n.localize(`ALIENSUN.Condition.${c.key}`)}));
    context.load = Math.round(system.load * 100) / 100;
    context.ammoReserve = system.ammo.map((a, i) => ({index: i, type: a.type, rounds: a.rounds}));
    context.overloaded = system.load > system.derived.carry;
    context.bulk = system.armor.bulk;
    context.clothingFeel = system.clothingFeel;
    context.money = this.#moneyContext();
    context.people = this.#peopleContext();
    return context;
  }

  /** The talent rows: rating, target number, what each level allows and the perk. */
  #talentRows(system) {
    return this.document.items.filter(i => i.type === "talent").sort((a, b) => a.name.localeCompare(b.name)).map(t => {
      const s = t.system, a = system.attributes[s.attribute];
      return {
        id: t.id, name: t.name, level: s.level, marked: s.marked, perk: s.perk, perkName: s.perkName, lifelong: s.lifelong,
        abbr: ATTRIBUTES[s.attribute]?.abbr ?? "?", dmLabel: a.dm > 0 ? `+${a.dm}` : `${a.dm}`, target: s.level + a.dm,
        rating: game.i18n.localize(`ALIENSUN.Rating.${skillRating(s.level)}`),
        description: s.description, perkText: s.perkText,
        milestones: s.milestones.map(m => {
          const [title, ...rest] = m.text.split(": ");
          return {at: m.at, reached: s.level >= m.at, title: rest.length ? title : "", text: rest.length ? rest.join(": ") : m.text};
        })
      };
    });
  }

  /** The Money section: balances in each currency, the ledger of income and expenses, and the choices for new ones. */
  #moneyContext() {
    const list = currencies();
    const book = this.document.system.money;
    const show = (amount, key) => money(list, amount, key);
    const credits = amount => money(list, amount, "cr");
    const choices = list.map(c => ({key: c.key, label: `${c.name} (${c.symbol})`}));
    const category = (dir, now) => [...new Set([...(dir === "in" ? INCOME : EXPENSES), ...(now ? [now] : [])])];
    return {
      balances: list.map(c => ({
        key: c.key, name: c.name, symbol: c.symbol, balance: balance(book, c.key), inCredits: credits(balance(book, c.key) * c.rate)
      })),
      worth: credits(worth(book, list)),
      income: credits(total(book, list, "in")),
      expenses: credits(total(book, list, "out")),
      debt: book.debt,
      choices,
      incomeCategories: INCOME,
      expenseCategories: EXPENSES,
      date: this.document.system.date,
      entries: book.entries.map((e, index) => {
        const fixed = e.cat === EXCHANGE || e.cat === CORRECTION;
        return {
          index, ...e, fixed, negative: e.dir === "out", categories: category(e.dir, e.cat), choices,
          inCredits: credits(signed(e) * currency(list, e.cur).rate)
        };
      }),
      opening: list.map(c => ({name: c.name, amount: show(opening(book, c.key), c.key), value: opening(book, c.key), inCredits: credits(opening(book, c.key) * c.rate)}))
        .filter(row => row.value)
    };
  }

  /** The People section: Bonds, Contacts, Allies and Enemies, each with its standing and whether they are still alive. */
  #peopleContext() {
    const people = this.document.items.filter(i => i.type === "contact");
    return {
      kinds: CONTACT_KINDS.map(kind => ({
        kind, label: game.i18n.localize(`ALIENSUN.Contact.Kind_${kind}`),
        rows: people.filter(p => p.system.kind === kind).sort((a, b) => a.name.localeCompare(b.name)).map(p => {
          const s = p.system;
          return {
            id: p.id, name: p.name || game.i18n.localize("ALIENSUN.Contact.Unnamed"), relationship: s.relationship,
            affiliation: s.affiliation, where: s.where, standing: s.standing, score: s.score, bond: kind === "Bond",
            status: s.status === "Living" ? "" : game.i18n.localize(`ALIENSUN.Contact.State_${s.status}`), lost: s.status !== "Living"
          };
        })
      })),
      any: people.length > 0
    };
  }

  /** One row of the gear tables. */
  #gearRow(item) {
    const s = item.system;
    const loc = key => s.rating?.[key] - s.damage?.[key];
    let summary = "";
    if ( item.type === "weapon" ) {
      summary = s.isGun
        ? `${game.i18n.localize("ALIENSUN.Gear.Class")} ${s.class}, ${s.damage} ${game.i18n.localize("ALIENSUN.Gear.Damage")}, ${s.magazine.value}/${s.magazine.max} ${s.loaded}`
        : `${s.damageType}, ${s.damage} ${game.i18n.localize("ALIENSUN.Gear.Damage")}`;
    } else if ( item.type === "armor" ) {
      summary = `${game.i18n.localize("ALIENSUN.Gear.Class")} ${s.class}, ${game.i18n.localize("ALIENSUN.Gear.AR")} ${LOCATIONS.map(loc).join("/")}, ${game.i18n.localize("ALIENSUN.Gear.Bulk")} ${s.bulk}`;
    }
    return {
      id: item.id, name: itemLabel(item.name, s.colour), quantity: s.quantity, condition: s.condition, ...conditionBoxes(s.condition),
      quality: game.i18n.localize(`ALIENSUN.Quality.${s.quality}`),
      carried: item.type === "armor" ? s.worn : !s.stored,
      field: item.type === "armor" ? "system.worn" : "system.stored",
      isArmor: item.type === "armor",
      damaged: item.type === "armor" && LOCATIONS.some(key => s.damage[key] > 0),
      uses: s.uses.max ? `${s.uses.value}/${s.uses.max}` : "",
      summary,
      isWeapon: item.type === "weapon",
      isGun: item.type === "weapon" && s.isGun,
      ammoChoices: item.type === "weapon" && s.isGun ? s.ammunition.map(type => ({type, selected: type === s.loaded})) : [],
      magazine: item.type === "weapon" && s.isGun ? `${s.magazine.value}/${s.magazine.max}` : ""
    };
  }

  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    // The Shopping tab keeps what is typed in the sheet, not in the character.
    this.element.querySelectorAll("[data-shop-field]").forEach(input => {
      input.addEventListener("change", event => {
        event.stopPropagation();
        setRow(this.#shop, input.closest("[data-shop-line]").dataset.shopLine, input.dataset.shopField, input.value);
        this.render();
      });
    });
    this.element.querySelectorAll("details[data-shop-details]").forEach(details => {
      details.addEventListener("toggle", () => this.#shop.open[details.open ? "add" : "delete"](details.dataset.shopDetails));
    });
    this.element.querySelector("[data-shop-search]")?.addEventListener("input", event => {
      this.#shop.search = event.target.value;
      this.#applyShopSearch();
    });
    this.element.querySelector("[data-shop-search]")?.addEventListener("change", event => event.stopPropagation());
    this.#applyShopSearch();
    this.element.querySelectorAll("[data-shop-setting]").forEach(input => {
      input.addEventListener("change", event => {
        event.stopPropagation();
        this.#shop[input.dataset.shopSetting] = input.type === "checkbox" ? input.checked : input.value;
        this.render();
      });
    });
    // Skill level and the improvement mark are embedded Item data, so they are saved individually.
    this.element.querySelectorAll("input[data-skill-level]").forEach(input => {
      input.addEventListener("change", async event => {
        event.stopPropagation();
        const item = this.document.items.get(input.dataset.skillLevel);
        const level = Math.max(0, Math.min(SKILL_MAX, Math.trunc(Number(input.value) || 0)));
        await item?.update({"system.level": level});
      });
    });
    // Gear fields (worn, put away, quantity, condition) are embedded Item data too.
    this.element.querySelectorAll("[data-gear-id]").forEach(input => {
      input.addEventListener("change", async event => {
        event.stopPropagation();
        const item = this.document.items.get(input.dataset.gearId);
        const field = input.dataset.gearField;
        let value = input.type === "checkbox" ? input.checked : input.value;
        if ( input.dataset.gearField === "system.stored" ) value = !input.checked; // The box says "on you".
        if ( input.type === "number" ) value = Math.max(0, Math.trunc(Number(value) || 0));
        await item?.update({[field]: value});
      });
    });
    // The kind of ammunition a gun is loaded with, and the rounds kept in reserve.
    this.element.querySelectorAll("select[data-ammo-for]").forEach(select => {
      select.addEventListener("change", async event => {
        event.stopPropagation();
        await this.document.changeAmmo(this.document.items.get(select.dataset.ammoFor), select.value);
      });
    });
    this.element.querySelectorAll("input[data-ammo-type]").forEach(input => {
      input.addEventListener("change", async event => {
        event.stopPropagation();
        await this.document.setAmmoReserve(input.dataset.ammoType, Math.max(0, Math.trunc(Number(input.value) || 0)));
      });
    });
    // Money: a balance typed in by hand, and a change to one field of a ledger entry.
    this.element.querySelectorAll("input[data-balance]").forEach(input => {
      input.addEventListener("change", async event => {
        event.stopPropagation();
        await this.document.setBalance(input.dataset.balance, Number(input.value) || 0);
      });
    });
    this.element.querySelectorAll("[data-entry-field]").forEach(input => {
      input.addEventListener("change", async event => {
        event.stopPropagation();
        const value = input.type === "number" ? Math.abs(Number(input.value) || 0) : input.value;
        await this.document.editLedgerEntry(Number(input.dataset.entryIndex), input.dataset.entryField, value);
      });
    });
    // Talents are Items too: level, the improvement mark and whether the Industry Perk is still held.
    this.element.querySelectorAll("[data-talent-field]").forEach(input => {
      input.addEventListener("change", async event => {
        event.stopPropagation();
        const field = input.dataset.talentField;
        const value = field === "level" ? Math.max(0, Math.min(SKILL_MAX, Math.trunc(Number(input.value) || 0))) : input.checked;
        await this.document.items.get(input.dataset.talentId)?.update({[`system.${field}`]: value});
      });
    });
    // The three Personality Traits are written together, so that none is lost.
    this.element.querySelectorAll("[data-trait]").forEach(input => {
      input.addEventListener("change", async event => {
        event.stopPropagation();
        const traits = Array.from({length: TRAIT_ROWS.length}, (_, i) => ({n: this.document.system.traits[i]?.n ?? "", t: this.document.system.traits[i]?.t ?? ""}));
        traits[Number(input.dataset.trait)][input.dataset.traitField] = input.value;
        await this.document.update({"system.traits": traits});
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

  /** Click a talent to roll it. */
  static #onRollTalent(event, target) {
    const talent = this.document.items.get(target.closest("[data-talent]").dataset.talent);
    return talent ? this.document.rollSkill(talent) : null;
  }

  /** Choose a talent from the talent list to add, at 25%. */
  static async #onAddTalent() {
    const list = await loadReference("talents");
    const owned = new Set(this.document.items.filter(i => i.type === "talent").map(i => i.name));
    const options = Object.entries(list).filter(([, t]) => !owned.has(t.n)).sort((a, b) => a[1].n.localeCompare(b[1].n))
      .map(([key, t]) => `<option value="${foundry.utils.escapeHTML(key)}">${foundry.utils.escapeHTML(t.n)} (${foundry.utils.escapeHTML(key.toLowerCase())})</option>`).join("");
    if ( !options ) return ui.notifications.info(game.i18n.localize("ALIENSUN.Talent.NoneLeft"));
    const key = await foundry.applications.api.DialogV2.wait({
      window: {title: game.i18n.localize("ALIENSUN.Talent.Add"), icon: "fa-solid fa-star"},
      classes: ["alien-suns"],
      content: `<div class="take-hit"><div class="field"><label>${game.i18n.localize("ALIENSUN.Talent.Choose")}</label><select name="talent">${options}</select></div></div>`,
      rejectClose: false,
      buttons: [
        {action: "add", label: "ALIENSUN.Talent.Add", icon: "fa-solid fa-plus", default: true, callback: (event, button) => button.form.elements.talent.value},
        {action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark", callback: () => false}
      ]
    });
    if ( !key ) return;
    // The attribute it is rolled with is the one of its choices the character is best at.
    const attributes = this.document.system.attributes;
    const choices = (list[key].a ?? []).map(name => ATTRIBUTE_KEYS[name]).filter(Boolean);
    const attribute = choices.reduce((best, k) => (attributes[k].active > attributes[best].active ? k : best), choices[0] ?? "emp");
    await this.document.createEmbeddedDocuments("Item", [talentItemData(list[key], {key, attribute})]);
  }

  /** Remove a talent, after one confirmation. */
  static async #onDeleteTalent(event, target) {
    const talent = this.document.items.get(target.closest("[data-talent]").dataset.talent);
    if ( !talent ) return;
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: {title: game.i18n.localize("ALIENSUN.Talent.DeleteTitle")},
      content: `<p>${game.i18n.format("ALIENSUN.Talent.ConfirmDelete", {name: foundry.utils.escapeHTML(talent.name)})}</p>`
    });
    if ( confirmed ) await talent.delete();
  }

  /** Choose skills from the skill list to add, or add a blank custom one. */
  static async #onAddSkill(event, target) {
    const group = target.dataset.category;
    const owned = new Set(this.document.items.filter(i => i.type === "skill").map(i => i.name));
    const choice = await pickSkills({owned, group});
    if ( !choice ) return;
    if ( choice === "blank" ) {
      const [skill] = await this.document.createEmbeddedDocuments("Item", [{
        name: game.i18n.localize("ALIENSUN.Skill.New"), type: "skill", img: "icons/svg/d20-grey.svg",
        system: {attribute: "aware"} // Any attribute can be chosen; the app starts a custom skill on Awareness.
      }]);
      return skill?.sheet.render({force: true});
    }
    if ( choice.length ) await this.document.createEmbeddedDocuments("Item", choice.map(entry => skillItemData(entry, this.document)));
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

  /** Run one round of bleeding. */
  static #onRollBleed() {
    return this.document.rollBleed();
  }

  /* -------------------------------------------- */
  /*  Gear                                        */
  /* -------------------------------------------- */

  /** Adding gear is shopping: show the Shopping tab. */
  static #onAddGear() {
    this.#tab = "shopping";
    return this.render();
  }

  /** Add a blank item to fill in by hand. */
  static async #onAddCustomGear() {
    const [item] = await this.document.createEmbeddedDocuments("Item", [{
      name: game.i18n.localize("ALIENSUN.Gear.New"), type: "gear", img: "icons/svg/item-bag.svg"
    }]);
    return item?.sheet.render({force: true});
  }

  /** Show only the shop lines that have every word of the search in their name, description or mechanics. */
  #applyShopSearch() {
    const words = this.#shop.search.toLowerCase().split(/\s+/).filter(Boolean);
    const lines = [...this.element.querySelectorAll("[data-shop-line]")];
    for ( const line of lines ) line.hidden = !words.every(word => line.dataset.search.includes(word));
    for ( const heading of this.element.querySelectorAll(".shop-group") ) {
      let next = heading.nextElementSibling, any = false;
      while ( next?.matches("[data-shop-line]") ) { any ||= !next.hidden; next = next.nextElementSibling; }
      heading.hidden = !any;
    }
    const none = this.element.querySelector("[data-shop-nomatch]");
    if ( none ) none.hidden = !lines.length || lines.some(line => !line.hidden);
  }

  /** Show another category of the shop. */
  static #onShopCategory(event, target) {
    this.#shop.category = target.dataset.category;
    this.#shop.kind = "";
    this.#shop.search = "";
    return this.render();
  }

  /** Narrow the shown category to one kind of gear in it (pistols, blades...), or back to all. */
  static #onShopKind(event, target) {
    this.#shop.kind = target.dataset.kind;
    return this.render();
  }

  /** Buy the line: take the money, add the gear. */
  static async #onShopBuy(event, target) {
    if ( await purchase(this.document, this.#shop, target.dataset.name) ) this.render();
  }

  /** Another colour or pattern for a garment. */
  static #onShopColour(event, target) {
    newColour(this.document, this.#shop, target.dataset.name);
    return this.render();
  }

  /** Roll the seller's price for Kludged or Ad-Hoc gear with Foundry's dice, and show it on the chat. */
  static async #onShopRoll(event, target) {
    const roll = await new Roll(`1d${Number(target.dataset.die)}`).evaluate();
    await roll.toMessage({speaker: ChatMessage.getSpeaker({actor: this.document}), flavor: `${target.dataset.name}: ${game.i18n.localize("ALIENSUN.Shop.SellersPrice")}`});
    setRow(this.#shop, target.dataset.name, "roll", roll.total);
    return this.render();
  }

  /** Fit an Enhancement from the list, and (if asked) take the Empathy it costs. */
  static async #onAddEnhancement() {
    const choice = await pickEnhancement(this.document);
    if ( !choice ) return;
    const {entry} = choice;
    const empathy = choice.takeEmpathy ? await rollEmpathyLoss(entry) : 0;
    await this.document.createEmbeddedDocuments("Item", [enhancementItemData(entry, {
      quality: choice.quality, condition: choice.condition, choice: choice.choice, empathy
    })]);
    if ( empathy ) {
      const was = this.document.system.attributes.emp.value, now = Math.max(0, was - empathy);
      await this.document.update({"system.attributes.emp.value": now});
      ui.notifications.info(game.i18n.format("ALIENSUN.Enhancement.Fitted", {
        name: entry.n, empathy: game.i18n.format("ALIENSUN.Enhancement.EmpathyLost", {was, now})
      }));
    }
  }

  static #onEditGear(event, target) {
    this.document.items.get(target.closest("[data-gear-row]").dataset.gearRow)?.sheet.render({force: true});
  }

  static async #onDeleteGear(event, target) {
    const item = this.document.items.get(target.closest("[data-gear-row]").dataset.gearRow);
    if ( !item ) return;
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: {title: game.i18n.localize("ALIENSUN.Gear.DeleteTitle")},
      content: `<p>${game.i18n.format("ALIENSUN.Gear.ConfirmDelete", {name: foundry.utils.escapeHTML(item.name)})}</p>`
    });
    if ( confirmed ) await item.delete();
  }

  /** Set the damage on a piece of armor back to nothing. */
  static async #onMendArmor(event, target) {
    const item = this.document.items.get(target.closest("[data-gear-row]").dataset.gearRow);
    await item?.update({"system.damage": Object.fromEntries(LOCATIONS.map(key => [key, 0]))});
  }

  /** Attack with a weapon. */
  static #onAttack(event, target) {
    const weapon = this.document.items.get(target.closest("[data-gear-row]").dataset.gearRow);
    return weapon ? this.document.rollAttack(weapon) : null;
  }

  /** Attack with fists, feet and elbows. */
  static #onAttackUnarmed() {
    return this.document.rollAttack(null);
  }

  /** Fill a gun's magazine from the reserve. */
  static #onReload(event, target) {
    const weapon = this.document.items.get(target.closest("[data-gear-row]").dataset.gearRow);
    return weapon ? this.document.reloadWeapon(weapon) : null;
  }

  /** Be hit: ask where and for how much. */
  static async #onTakeHit() {
    const options = LOCATIONS.map(key => `<option value="${key}">${game.i18n.localize(`ALIENSUN.Location.${key}`)}</option>`).join("");
    const content = `<div class="take-hit">
      <div class="field"><label>${game.i18n.localize("ALIENSUN.Body.HitWhere")}</label><select name="location">${options}</select></div>
      <div class="field"><label>${game.i18n.localize("ALIENSUN.Body.HitDamage")}</label><input type="number" name="amount" value="1" min="0" step="1" autofocus></div>
      <label class="checkbox"><input type="checkbox" name="armor" checked> ${game.i18n.localize("ALIENSUN.Body.HitArmor")}</label>
    </div>`;
    const hit = await foundry.applications.api.DialogV2.wait({
      window: {title: game.i18n.localize("ALIENSUN.Body.TakeHit"), icon: "fa-solid fa-burst"},
      classes: ["alien-suns"],
      content,
      rejectClose: false,
      buttons: [
        {
          action: "hit", label: "ALIENSUN.Body.TakeHit", icon: "fa-solid fa-burst", default: true,
          callback: (event, button) => {
            const form = button.form.elements;
            return {location: form.location.value, amount: Math.max(0, Math.trunc(Number(form.amount.value) || 0)), armor: form.armor.checked};
          }
        },
        {action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark", callback: () => false}
      ]
    });
    if ( hit?.amount ) await this.document.takeHit(hit.location, hit.amount, {armor: hit.armor});
  }

  /** Make a Composure save against a source of stress. */
  static #onRollSave() {
    return this.document.rollSave();
  }

  /** Mark the character as hardened to a kind of stress, or to a whole group of them. */
  static async #onAddHardened() {
    const triggers = await loadReference("stressors");
    const groups = [...new Set(triggers.map(x => x.g))];
    const options = groups.map(g => `<optgroup label="${g}"><option value="${g}">${game.i18n.format("ALIENSUN.Stress.AllOf", {group: g})}</option>${
      triggers.filter(x => x.g === g).map(x => `<option value="${g}: ${x.n}">${x.n}</option>`).join("")}</optgroup>`).join("");
    const chosen = await foundry.applications.api.DialogV2.wait({
      window: {title: game.i18n.localize("ALIENSUN.Stress.AddHardened"), icon: "fa-solid fa-shield-halved"},
      classes: ["alien-suns"],
      content: `<div class="take-hit"><div class="field"><label>${game.i18n.localize("ALIENSUN.Stress.Trigger")}</label><select name="trigger">${options}</select></div></div>`,
      rejectClose: false,
      buttons: [
        {action: "add", label: "ALIENSUN.Stress.AddHardened", icon: "fa-solid fa-plus", default: true, callback: (event, button) => button.form.elements.trigger.value},
        {action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark", callback: () => false}
      ]
    });
    if ( chosen && !this.document.system.hardened.includes(chosen) ) await this.document.update({"system.hardened": [...this.document.system.hardened, chosen]});
  }

  /** Take a Condition, an Addiction or a hardened trigger off the character. */
  static async #onRemoveMind(event, target) {
    const {list, index} = target.dataset;
    const items = this.document.system[list].map(x => (typeof x === "object" ? {...x} : x));
    items.splice(Number(index), 1);
    await this.document.update({[`system.${list}`]: items});
  }

  /* -------------------------------------------- */
  /*  Money and people                            */
  /* -------------------------------------------- */

  /** Add an income or an expense from the boxes of the "new entry" row. */
  static async #onAddEntry(event, target) {
    const row = target.closest("[data-new-entry]");
    const field = name => row.querySelector(`[data-new="${name}"]`);
    const amount = Math.abs(Number(field("amount").value) || 0);
    if ( !amount ) return ui.notifications.warn(game.i18n.localize("ALIENSUN.Money.NoAmount"));
    await this.document.addLedgerEntry({
      what: field("what").value, cat: field("cat").value, dir: target.dataset.dir, amount, cur: field("cur").value
    });
  }

  /** Remove a ledger entry and give the money back, after one confirmation. */
  static async #onRemoveEntry(event, target) {
    const index = Number(target.closest("[data-entry-row]").dataset.entryRow);
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: {title: game.i18n.localize("ALIENSUN.Money.RemoveTitle")},
      content: `<p>${game.i18n.localize("ALIENSUN.Money.ConfirmRemove")}</p>`
    });
    if ( confirmed ) await this.document.removeLedgerEntry(index);
  }

  /** Change an amount from one currency to another. */
  static async #onExchange(event, target) {
    const row = target.closest("[data-exchange]");
    const field = name => row.querySelector(`[data-exchange-${name}]`);
    const amount = Math.abs(Number(field("amount").value) || 0), from = field("from").value, to = field("to").value;
    const feeText = field("fee").value.trim();
    if ( feeText === "" ) return ui.notifications.warn(game.i18n.localize("ALIENSUN.Money.NoFee"));
    const fee = Math.min(100, Math.max(0, Number(feeText) || 0));
    const got = convert(currencies(), amount, from, to, fee);
    if ( !amount || from === to || !got ) return ui.notifications.warn(game.i18n.localize("ALIENSUN.Money.NoExchange"));
    await this.document.exchangeMoney(amount, from, to, fee);
  }

  /**
   * Click a Condition box: the item is left with that many boxes. Clicking the last full box takes it away, so one
   * click wears an item down a level.
   */
  static async #onSetCondition(event, target) {
    const item = this.document.items.get(target.dataset.itemId);
    if ( !item ) return;
    const wanted = Number(target.dataset.box);
    const boxes = wanted === conditionBoxes(item.system.condition).conditionLeft ? wanted - 1 : wanted;
    await item.update({"system.condition": CONDITIONS[CONDITIONS.length - 1 - boxes].key});
  }

  /** Roll a D20 for the exchange fee, in percent, and put it in the fee box. */
  static async #onRollFee(event, target) {
    const roll = await new Roll("1d20").evaluate();
    await roll.toMessage({speaker: ChatMessage.getSpeaker({actor: this.document}), flavor: game.i18n.localize("ALIENSUN.Money.FeeRoll")});
    target.closest("[data-exchange]").querySelector("[data-exchange-fee]").value = roll.total;
  }

  /** Add a Bond, Contact, Ally or Enemy and open its sheet. */
  static async #onAddPerson(event, target) {
    const kind = target.dataset.kind;
    const [person] = await this.document.createEmbeddedDocuments("Item", [{
      name: game.i18n.localize("ALIENSUN.Contact.New"), type: "contact", img: "icons/svg/mystery-man.svg", system: {kind}
    }]);
    return person?.sheet.render({force: true});
  }

  static #onEditPerson(event, target) {
    this.document.items.get(target.closest("[data-person]").dataset.person)?.sheet.render({force: true});
  }

  static async #onDeletePerson(event, target) {
    const person = this.document.items.get(target.closest("[data-person]").dataset.person);
    if ( !person ) return;
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: {title: game.i18n.localize("ALIENSUN.Contact.DeleteTitle")},
      content: `<p>${game.i18n.format("ALIENSUN.Contact.ConfirmDelete", {name: foundry.utils.escapeHTML(person.name)})}</p>`
    });
    if ( confirmed ) await person.delete();
  }
}
