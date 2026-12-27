# Tracking

One file per kind of item, numbered in the order they were found. Never renumber; close an item by moving it to **Done** with the commit.

- **B** — bugs (something does not work as intended): `BUGS.md`
- **UX** — UX tweaks (works, but could be nicer): `UX.md`
- **F** — features (new things): `FEATURES.md`

## Standing rules (apply to every new window or template)

- **Every window scrolls.** Any new ApplicationV2 window or dialog must have `overflow-y: auto` on its `.window-content` (or a scrollable region inside it) so long content never gets stuck. Check this before calling a window done. (From UX1.)
- Nothing here has been run in Foundry unless the entry says so; mark an item "verified" only after it was seen working.
