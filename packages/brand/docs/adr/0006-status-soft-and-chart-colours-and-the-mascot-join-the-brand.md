# ADR 0006: Status, soft and chart colours, and the mascot join the brand

## Status

Accepted

## Context

The owner decided on 2026-11-28 that the Dashboard and its Demo must be warmer: more colour, the
robot mascot, icons and encouraging words. The Dashboard had come to feel "too sad": its figures
drew only on the neutral palette and one orange, so a good month, a warning and a failed check all
looked alike, and nothing marked a moment as one to look at. This ADR records the brand foundation
for that change only, the colour roles and the Mascot Poses; wiring them into `apps/web` is a later
change.

## Decision

**Semantic Token Contract v4 adds twelve colour roles.** They sit with the other colours, after
`color.stage.foreground`:

- `color.success`, `color.success.soft`, `color.warning`, `color.warning.soft`, `color.info` and
  `color.info.soft`: the six status roles. A status carries no `.foreground` pair of its own,
  because a status is ink on its own soft tint: `color.success` on `color.success.soft`, never a
  separate text role. The light Theme takes `green700`/`green50`, `amber700`/`amber50` and
  `sky700`/`sky50`; the dark one takes `green400`/`green950`, `amber400`/`amber950` and
  `sky400`/`sky950`.
- `color.accent.soft`: the tint under an accent state, `orange50` in the light Theme and the
  custom `orange975` (`#341409`) in the dark one. `color.accent` itself stays the ink.
- `color.chart.1` to `color.chart.5`: the Chart Palette, blue, teal, violet, pink and orange:
  `blue600`/`teal700`/`violet600`/`pink700`/`orange700` in the light Theme and
  `blue400`/`teal400`/`violet400`/`pink400`/`orange600` in the dark one.

**Orange stays out of chart 1–4.** In the Dashboard orange already means "free to stop": the
net-worth line is grey while the plan is still working and turns orange once it lasts. A chart
series painted orange would make that claim at a glance about a figure that does not carry it. The
first four chart roles are therefore blue, teal, violet and pink. Orange is chart 5, available only
to a chart that already carries four other series, so it can be the last resort and never the first
thing a chart says.

**Contrast is asserted, not assumed.** Every status is a text pair at 4.5:1 against `background`,
`card`, `muted`, its own Soft Tint, and `foreground` and `muted.foreground` on that tint; accent is
held to the same floor on `background`, `card`, `accent.soft`, and `foreground` and
`muted.foreground` on `accent.soft`. The Chart Palette is a non-text pair at 3:1 (WCAG 2.2
SC 1.4.11) against `background`, `card` and `muted`. The tightest pairs are the light accent on
`accent.soft` at 4.88:1, the dark accent on `accent.soft` at 4.72:1 and the dark `chart.5` on
`muted` at 4.25:1; every pair passes with the primitives above. `brands/brands.test.ts` checks every
pair in both Themes through the one `CONTRAST_PAIRS` list, so a later value cannot quietly fall
below a floor.

**The Mascot Poses are optional Brand Assets.** The eleven cut-out WebPs are copied from
`apps/site/public/mascot/` into `brands/trajectonomics/assets/mascot/`, using the green-screen
method in [apps/site ADR 0026](../../../../apps/site/docs/adr/0026-the-mascot-is-a-rendered-cut-out.md).
The Site keeps its own committed copy, and `apps/site/scripts/mascot-poses.test.ts` holds the two
byte-identical. The build copies every `*.webp` from a brand's `assets/mascot/` to
`dist/brands/<brand>/mascot/` when the folder exists and builds unchanged when it does not, so a
white-label brand is not forced to ship art it does not have; the folder is not in the required
assets. Because `./current/*` already maps the selected brand wholesale, a pose resolves as
`@trajectonomics/brand/current/mascot/<pose>.webp` with no `exports` change.

**Contract v4 is breaking for `defineTheme` callers.** The role set is closed, so a Theme built
from a caller's own input now fails with `MISSING_CONTRACT_ROLE` until it resolves the twelve new
roles. It ships with Contract version 4 and a `feat!` commit. On the CSS surface the change is
additive: the twelve `--ds-` properties and their Tailwind Theme Stylesheet names join the Web
Consumer Contract as a minor release.

## Considered alternatives

- **A `.foreground` role for each status.** Rejected. It would double the role count to carry a
  pairing a status never needs, since a status is ink on its own Soft Tint and the tint's body and
  secondary text are the page's existing roles.
- **Orange as `color.chart.1`.** Rejected. It would take the "free to stop" meaning into the first
  series of every chart and make the Dashboard's one strong colour ambiguous.
- **A required mascot folder in `REQUIRED_ASSETS`.** Rejected. It would fail every white-label
  brand that has no mascot art, for a decoration the Dashboard's structure does not depend on.
- **Name the chart roles by hue (`color.chart.blue`).** Rejected. A role is named by purpose; the
  order is what a chart reads, and a hue name would freeze one palette against a later one.

## Consequences

- Every Theme, built-in or consumed, resolves twelve more roles. A Theme that does not fails
  `defineTheme` until it does.
- The Dashboard and its Demo can paint a status in its colour on its tint, and a chart in five
  distinguishable marks, without a colour literal outside the brand.
- A chart that needs a sixth series has no role for it. It is a later decision, and the fifth role
  is where orange begins, not the first.
- The brand now carries the mascot's poses. A change to a pose is a brand change, and the Site's
  byte-for-byte test fails until it copies the new file.
