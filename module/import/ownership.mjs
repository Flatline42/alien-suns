/**
 * Foundry only makes the creating user the owner of a document in some paths (compendium import), not for a plain
 * Actor.create. Without this, a player who imports or builds a character cannot open it until the GM shares it.
 */

/** Actor data with the current user as its owner, keeping any ownership already set. */
export function ownedByCurrentUser(data) {
  const owner = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
  return {...data, ownership: {...(data.ownership ?? {}), [game.user.id]: owner}};
}
