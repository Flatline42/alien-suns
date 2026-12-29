/**
 * The Quality of what a career issues. Some careers always issue one Quality; others by rank or standing in the
 * organization; the rest keep the Quality their page writes on the item itself. A port of the app's `issueQ`, `forced`,
 * `standing` and `reissue`, checked in tests/career.oracle.test.mjs.
 */
/** Careers whose issue is always graded by these rules, even when the page names a Quality on the item. */
export const RULED = ["recon", "navy", "marines", "peacekeepers", "intelligence", "criminals", "colonials", "belters", "medical"];

const ISSUE = {
  recon: "Hi-Tech", navy: "Elite", marines: "Reliable (Military)", peacekeepers: "Standard", intelligence: "Elite", colonials: "Standard",
  enforcement: "Reliable (Military)", entertainment: "High-End", smugglers: "Cheap"
};

/** Lines that are papers, rights and stock rather than equipment: they have no Quality to grade. */
export const PAPERS = /ration|voucher|licen[cs]e|warrant|ticket|\bID\b|articles|^number|credential|tracker tag|papers|manifest|ledger|\bkey\b|legal name|identity|trade stock|breeding stock|goods worth|relics for sale|allowance|favors/i;

/**
 * The Quality a career issues.
 * @param {string} id  The career.
 * @param {object} o   `{rank, org, up, native}`: Rank, organization (Cartel, Syndicate...), the upper rank table, a native Belter.
 * @param {function(number): number} d  One die, for the careers that issue a random lowly Quality.
 */
export function issueQuality(id, o, d) {
  const some = list => list[d(list.length, "", {auto: true}) - 1];
  if ( id === "criminals" ) return Number(o.rank) >= 7 || /cartel|syndicate|firm/i.test(o.org || "") ? "Elite" : "Cheap";
  if ( id === "corporate" ) return Number(o.rank) >= 4 ? "Elite" : "High-End";
  if ( id === "belters" ) return o.native ? some(["Kludged", "Ad-Hoc"]) : "Standard";
  if ( id === "medical" ) return o.up ? "High-End" : "Reliable (Industrial)";
  if ( id === "streets" ) return some(["Ad-Hoc", "Knock-off"]);
  if ( id === "incarceration" ) return some(["Kludged", "Inferior"]);
  return ISSUE[id] || "Standard";
}

/** Whether the character is on the upper rank table of the career (officers, specialists, the higher grade). */
const onUpperTable = (S, career) => S.ladder !== undefined ? S.ladder === 1
  : ((career.ranks[1] || {}).rows || []).some(r => r.title === S.title);

/** What the Quality of the issue depends on, as it stands now. */
export const standing = (ch, S, career) => ({rank: S.rank, org: S.sub, up: onUpperTable(S, career), native: !!ch.belter});

/**
 * The Quality to force on a line of issued gear, or undefined to leave the page's own. A line that is papers, or that
 * names its own Quality in a career not in `RULED`, is left alone.
 */
export function forcedQuality(ch, S, career, text, parseGear, d) {
  const {n: name, q: named} = parseGear(text);
  return PAPERS.test(name) || named && !RULED.includes(S.id) ? undefined : issueQuality(S.id, standing(ch, S, career), d);
}

/** A promotion, or a move up into a Cartel, replaces what was issued with better: Elite. Returns history lines. */
export function reissue(ch, S, career, d) {
  if ( !["criminals", "corporate"].includes(S.id) || issueQuality(S.id, standing(ch, S, career), d) !== "Elite" ) return [];
  const worse = ch.items.filter(i => i.issued === S.name && ["Cheap", "High-End"].includes(i.q));
  for ( const item of worse ) item.q = "Elite";
  return worse.length ? ["Issued gear is now Elite Quality"] : [];
}
