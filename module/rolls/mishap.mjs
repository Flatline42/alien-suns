/** The chat lines for what a bad result does to the weapon or tool in hand. Used by attacks and by rolls with a tool. */

const t = key => game.i18n.localize(key);
const f = (key, data) => game.i18n.format(key, data);

/**
 * @param {object} mishap  From attackMishap.
 * @param {"weapon"|"tool"} thing
 * @param {Roll[]} rolls   Dice rolled for the mishap are added to this list, so they show in chat.
 * @returns {Promise<string[]>}
 */
export async function mishapLines(mishap, thing, rolls) {
  const lines = [];
  const name = t(`ALIENSUN.Attack.Thing_${thing}`);
  if ( mishap.event === "jam" ) lines.push(f("ALIENSUN.Attack.Jams", {thing: name, penalty: mishap.jam}));
  else if ( ["drop", "toss", "fling"].includes(mishap.event) ) {
    lines.push(f(`ALIENSUN.Attack.Event_${mishap.event}`, {
      thing: name,
      jam: mishap.orJams ? f(mishap.hardJam ? "ALIENSUN.Attack.OrJamsHard" : "ALIENSUN.Attack.OrJams", {penalty: mishap.jam}) : mishap.orMisfires ? t("ALIENSUN.Attack.OrMisfires") : ""
    }).trim());
  }
  if ( mishap.misfire ) {
    const misfire = await new Roll("1d10").evaluate();
    rolls.push(misfire);
    lines.push(f("ALIENSUN.Attack.Misfire", {n: misfire.total}));
  }
  return lines;
}
