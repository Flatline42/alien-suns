# UX tweaks

## Open

(none)

## Done

- **UX1** — Builder window cannot scroll, so rows below Composure and the buttons are unreachable (screenshot, Attributes prompt). Fix: the window content is a fixed-height flex column and `.builder-body` (flex 1, min-height 0) scrolls on its own. Became a standing rule in README.md. *Fixed, not yet verified in Foundry.*
- **UX2** — A "Roll all" button for the Attributes group (and any prompt with several rows), at the top so it is always visible. Added; the existing "Roll this for me" stays at the bottom. Also the Attributes prompt is now headed "Attributes" instead of "Strength 3D8". *Done, not yet verified in Foundry.*
