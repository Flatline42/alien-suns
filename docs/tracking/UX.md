# UX tweaks

## Open

- **UX3** — Personality Traits prompt: three D100 rolls that read off the same table. Show the three entries stacked at the top, with the one roll chart below them (not a copy of the chart under each roll), and highlight the rows for all three rolls. The author likes the current highlighting. *Not fixed yet; the author is batching fixes after the full walk-through.*

## Done

- **UX1** — Builder window cannot scroll, so rows below Composure and the buttons are unreachable (screenshot, Attributes prompt). Fix: the window content is a fixed-height flex column and `.builder-body` (flex 1, min-height 0) scrolls on its own. Became a standing rule in README.md. *Verified working in Foundry by the author.*
- **UX2** — REVERSED. A top "Roll all" button was added, then removed: the bottom buttons ("Roll this for me") were only unseen because of UX1, so they are enough. The "Attributes" heading on that prompt stays.
