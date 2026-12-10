---
status: accepted
---

# The Dashboard is light only

The owner decided on 2026-12-10 to change the app to the brand's white tone: cream (`#faf7f0`) and white, the
light Theme the Site and the docs already ship. [ADR 0054](0054-the-dashboard-is-full-width-and-dark-only.md)
made the dark Theme the only one; this record supersedes that Theme decision only. The rest of ADR 0054
stands: the Dashboard is full width, Settings sits at the bottom of the sidebar, secondary controls are
transparent, there is no Theme switch, and the browser checks open each page once.

## Decision

- **The light Theme is the only Theme.** `src/app.html` states `data-theme="light"` on `<html>`, one
  `theme-color` of `#faf7f0` with no media query, and the manifest states the same colour. The Theme
  background is the light Theme's `--ds-color-background` (cream), and its cards are white. No switch returns:
  a stored `traj.theme` is still ignored, so the page is light on every device, whatever the system asks and
  whatever was stored earlier. `global.css` imports the brand's `light.css` and not `dark.css`; `light.css`
  resolves every role of the Semantic Token Contract, so nothing is lost.
- **Print stays black on white.** The `@media print` block in `global.css` still pins the same black-on-white
  palette on paper, now on `:root` and `[data-theme="light"]`; the palette itself is unchanged, because it
  already stated the light values. `base.css` states only `color-scheme: light` for the screen.
- **The browser checks run once, in the light Theme.** `browser/demo.ts` asserts `data-theme="light"`. One
  check emulates `colorScheme: "dark"` and stores `traj.theme=dark` before the load, and asserts the page
  still states `data-theme="light"` with the cream background (`rgb(250, 247, 240)`). The print check reads
  the screen surfaces it bans from paper from `light.css`, leaving out the card, which is white on the light
  screen and white on paper by the print palette's own choice.

## Consequences

- The dark Theme's CSS is no longer loaded. The Semantic Token Contract states every role in `light.css`,
  so a component that uses a role is unaffected; one that hard-codes a dark colour would now stand out on
  the cream ground.
- A stored `traj.theme` and the system's colour-scheme preference still change nothing, as ADR 0054 left
  them; a value stored for the dark Theme is now the one that is ignored.
- The Dashboard, its Demo and the hosted Demo now draw on the same cream ground and white cards as the
  Site and the docs, instead of the one dark surface in the organisation's pages.
