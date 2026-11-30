# ADR 0007: The brand owns its own icon set, Slab Cut, and every app draws it

## Status

Accepted

## Context

The owner decided on 2026-11-30 that the organisation will not ship prebuilt icons. Today every app
draws Lucide: the Dashboard, the Site, the docs and OpenJot all depend on a third party's shapes,
so no app can carry the brand and a white-label brand cannot change the icon language at all. The
Dashboard also has status icons whose meaning is carried by colour alone, and a previous decision
not to redraw them is recorded in [apps/web ADR 0034](../../../../apps/web/docs/adr/0034-every-page-is-warm-colour-icons-the-mascot-and-encouraging-words.md).
This ADR records the icon language and where it lives; wiring the Dashboard to it is a later change.

## Decision

**The brand folder owns a closed set of 104 original icons, drawn in "Slab Cut".** In one paragraph:
the canvas is `0 0 24 24` on a 0.5 grid; fill only, `currentColor` from the root, no strokes, no
curves, no transforms, only `path`/`rect`/`polygon`; two weights, a 3-unit slab and a 2-unit
square-ended rule; every outer convex corner cut at 45 degrees with a 1.5-unit chamfer and every
round thing a regular octagon; diagonals at 45 degrees except the named triangle and trajectory
exceptions; every object, navigation, category and state icon standing on a 1.5-unit baseline at
y 20.5..22 with its bottom edge at y 19, while controls float centred; exactly one `accent` part on
each baselined icon and none on a control; and state icons differing by shape, not colour —
`circle-check` is an octagon frame, `circle-alert` a solid octagon with cut-outs, `info` a frame
with a bar and `party-popper` a cone with confetti. The full rules are in
[docs/icons.md](../icons.md). The twelve masters that fix the proportions are `house`, `wallet`,
`trending-up`, `triangle-alert`, `user`, `calendar`, `circle-check`, `info`, `clock`, `chevron-down`,
`x` and `plus`, the files in
[`brands/trajectonomics/assets/icons/`](../../brands/trajectonomics/assets/icons/). Their geometry
is kept as drawn except `plus`, redrawn on 2026-11-30 with square ends when the spec settled that
parts 2 units wide or less get square ends.

**A brand ships the set, and the build checks it.** `ICON_NAMES` is the closed contract: a brand
folder must contain exactly those SVG files, and each one must pass `lintIcon` (the mechanical
rules) and `inspectSvg` (the safety rules). The build emits `icons.mjs` and `icons.d.mts` into
`dist/brands/<brand>/` and mirrors them into `dist/current/`, so an app reads `current/icons.mjs`
and never imports an SVG. A white-label brand swaps the whole language by changing its own folder;
the app's import path does not move.

**Accent is opt-in.** `.icon-accent-on .accent { fill: var(--ds-color-accent) }` ships as
`icons.css`. Without that class an accent part is `currentColor` like every other part, so an icon
reads fully in one colour and a state icon stays one colour in its state colour. No app can paint
an accent by accident.

## Considered alternatives

- **Keep Lucide.** Rejected. It is a prebuilt third-party set the owner explicitly does not want,
  it cannot be swapped per brand, and its rounded strokes and curves contradict the mark.
- **Rounded line icons with an orange dot.** Rejected. The dot is decoration rather than structure,
  and the curves and thin strokes disappear at 16 px.
- **A duotone set.** Rejected. Two ink weights in a state colour make the state ambiguous and give
  no single-colour reading.
- **The pebble and visor concept boards.** Rejected. They were useful for silhouettes only; their
  accent placement was loose, some icons carried more than one accent, and neither followed the
  baseline or the chamfer rules.
- **A diagonal negative-space slice through every icon.** Rejected by the owner. It would break
  the familiar silhouettes and make small icons noisy.

## Consequences

- Every brand ships exactly the same 104 names with the same component shape. An app can be moved
  from Lucide to Slab Cut mechanically, name by name, without renaming anything.
- The Dashboard, the Site and OpenJot still use Lucide until their own changes switch them; their
  icon work is not part of this decision's implementation.
- The Dashboard ADR 0034 rejection of "Redrawing the status icons" is superseded in the Dashboard
  PR: these are drawn icons whose states differ by shape, not a recoloring of the old ones.
- A new icon or a change to an existing one is a brand change: the generated module, the contact
  sheet and every app that reads `current/icons.mjs` pick it up on the next build.
