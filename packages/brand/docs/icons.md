# Slab Cut: the Trajectonomics icon set

Owner decision 2026-11-30: one icon language of our own replaces Lucide in every app. The style is
**Slab Cut**: the Slab & Baseline structure (heavy slabs, square-ended rules, every object standing
on a baseline) with the logo mark's 45-degree cut corners. There is **no diagonal negative-space
slice** through an icon — the owner rejected it. Each icon keeps the silhouette everyone already
recognises; the brand shows in the construction, never by distorting the silhouette.

This document is the construction spec. The twelve masters that fix the weights, proportions,
chamfers and baseline are in [`brands/trajectonomics/assets/icons/`](../brands/trajectonomics/assets/icons/):
`house.svg`, `wallet.svg`, `trending-up.svg`, `triangle-alert.svg`, `user.svg`, `calendar.svg`,
`circle-check.svg`, `info.svg`, `clock.svg`, `chevron-down.svg`, `x.svg` and `plus.svg`. Their
geometry is kept as drawn in every brand that ships the set, apart from three construction fixes on
2026-11-30: `plus` was redrawn with square ends, and `wallet` and `clock` had holes cut under the
accent so no ink is painted twice. None changes the silhouette. A new icon is checked against the
masters by eye and by
[`scripts/icons.ts`](../scripts/icons.ts). The rendered result is in
[`docs/screenshots/icons.png`](screenshots/icons.png).

## Canvas

- `viewBox="0 0 24 24"`, live area x 2..22, y 2..22. Coordinates on a 0.5 grid.
- Rendered at 16, 18, 20 and 24 px. Design for 16 px first.

## Drawing

- Fill only. Every shape is a filled `path`, `rect` or `polygon`. No `stroke`, no `fill` attribute,
  no `style`, no `transform`, no `class` other than `accent`, no `circle`/`ellipse`, no curves
  (`a`, `c`, `q`, `s` path commands are forbidden). The SVG root sets `fill="currentColor"`; parts
  inherit it. The one exception is `fill-rule="evenodd"`, which is allowed on any `path` whose
  subpaths cut holes (the solid state of `circle-alert`, the frame of `copy`).
- Two weights only:
  - **slab** = 3 units thick: the heavy part that carries the icon (a roof, a header, a lid, a
    body's top, an arrow's shaft).
  - **rule** = 2 units thick: walls, frames, inner lines, controls' strokes.
- Minimum counter (any gap between two parts, any hole) = 2 units, so it survives 16 px. The
  baseline gap is the one exception (1.5).
- **Corners:** every OUTER convex corner is cut at 45 degrees with a 1.5-unit chamfer (1 unit on
  parts under 4 units wide). Inner (concave) corners stay square. Rule ends are square (butt),
  never rounded.
- **No curves anywhere.** A round thing (a coin, a clock, a head, a wheel, a ring) is a regular
  octagon: a square with 45-degree corners cut at ~29% of its side.
- Diagonals run at exactly 45 degrees, with named exceptions: a triangle (`triangle-alert` and any
  other true triangle) uses about 0.56 horizontal per 1 vertical, and the rising "trajectory"
  (trending-*, growth, income) may use the logo's steeper rise.
- Exceptions agreed after the masters (2026-11-30): the minimum counter inside a triangle is 1.5;
  a person's shoulders are one solid "bust" trapezoid about 7.5 tall (not a 3-unit slab); calendar
  date blocks are 3 wide by 2.5 tall; parts 2 units wide or less get square ends, never a chamfer (a 0.5 chamfer renders as a rounded end and reads as Lucide).

## Baseline

- Object, navigation, category and state icons stand on a **baseline**: a rule 1.5 units tall at
  y 20.5..22, spanning exactly the object's footprint width (not the full canvas), with square
  ends. The object's bottom edge sits at y = 19 (a 1.5-unit gap above the baseline).
- **Controls have no baseline** and are centred in 3..21. The closed set in `CONTROL_ICONS` is
  `arrow-down`, `arrow-left`, `arrow-left-right`, `arrow-right`, `arrow-up-right`, `check`,
  `chevron-down`, `chevron-left`, `chevron-right`, `chevron-up`, `copy`, `delete`, `ellipsis`,
  `loader`, `maximize`, `menu`, `minus`, `plus`, `repeat`, `rotate-ccw`, `search`, `x`, `zoom-in`
  and `zoom-out`. They use the rule weight with square ends and chamfered outer corners.

## Accent

- Every baselined icon has exactly ONE part with `class="accent"` (a door, a clasp, the tallest bar,
  the exclamation bar, a date square). Never the baseline, never more than 30% of the object's ink.
  Controls have none. The named exception: the accent may reach about half the ink when it IS the
  icon's data — the tallest bar of a bar chart (`trending-up`, `trending-down`, `chart-column`) and
  the header of `calendar`.
- The accent is painted only where an app opts in: `.icon-accent-on .accent { fill: var(--ds-color-accent) }`
  (shipped as [`icons.css`](../icons.css)). Otherwise it is `currentColor` like the rest, so a
  state icon in its state colour stays one colour. The icon must read fully in one colour.

## States (must differ by SHAPE, not colour)

- ok `circle-check`: chamfered octagon frame (rule) with a square-ended check (rule) inside, on
  baseline.
- done `party-popper`: a solid slab cone rising to the upper right with three square confetti
  blocks, on baseline.
- warning `triangle-alert`: triangle FRAME (rule weight, chamfered corners) with a solid
  exclamation inside: upright bar (accent) and a square dot below it.
- behind `clock`: octagon frame with two hands (rule) at 12 and 3.
- info `info`: octagon frame with a square dot above an upright bar.
- error `circle-alert`: octagon SOLID with an upright bar and dot cut out (solid vs. frame
  separates error from info at a glance).

## What the lint measures

[`scripts/icon-geometry.ts`](../scripts/icon-geometry.ts) samples each part at cell centres of a
0.25-unit grid, honours even-odd holes, and applies five mechanical rules. The build, the
per-brand test and `bun run check` all fail while any rule is broken:

- **G1 — live area.** Every marked cell lies in 2..22 on both axes; controls lie in 3..21.
- **G2 — the baseline.** Object ink never reaches below y 19, its lowest edge sits at y 19 (a pointed bottom, in `activity`, `receipt`, `sparkles` and `star`, may end at 18..19),
  and the baseline spans exactly the same x range as the object above it.
- **G3 — accent share.** Accent cells are at most 30% of the object's ink. The four data icons
  (`calendar`, `chart-column`, `trending-down`, `trending-up`) may reach 55%.
- **G4 — centred controls.** A control's ink bounding box is centred on x 12 and y 12, within
  half a unit.
- **G5 — no wasted parts.** No plain part is completely hidden under other parts, and no accent
  has more than 10% of its cells painted over other ink.

One construction rule is **not** mechanical: parts 2 units wide or less must have square ends.
Check those by eye in the contact sheet at 24 and 16 px.

## Files and pipeline

- One file per icon, named by the key the apps use (`house.svg`, `circle-check.svg`); the name is
  only a key. Each brand folder ships exactly the names in `ICON_NAMES`; the build and the test
  both fail on a missing or extra file.
- Shape of a file:

  ```svg
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">
    <path d="..."/>
    <rect class="accent" x=".." y=".." width=".." height=".."/>
  </svg>
  ```

- The root also carries `aria-hidden="true"`. These files are decorative sources, not standalone
  images in a document: the app parses the parts and labels the control it renders. The masters'
  artwork, weights, chamfers and baseline are unchanged apart from `plus` (square ends) and `wallet`
  and `clock` (even-odd holes where the accent sits); none of those changes the silhouette.
- An app never imports an SVG. It reads `current/icons.mjs`, a frozen map of parsed parts, and
  draws them in its own component. `icons.d.mts` gives it the `IconName` and `IconElement` types
  without a source import.
- `bun run icon-sheet docs/screenshots/icons.png` regenerates the contact sheet in both panels.
