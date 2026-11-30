---
status: accepted
---

# The Dashboard draws the brand's own Slab Cut icons

The owner decided on 2026-11-30 that one icon language of our own replaces Lucide in every app. [Brand ADR 0007](../../../../packages/brand/docs/adr/0007-the-brand-owns-its-own-icon-set.md) defines **Slab Cut**: heavy slabs, square-ended rules, 45-degree cut corners, no curves, fill only. The Dashboard is the first app to draw it. Its navigation, states, Flow categories and controls no longer hold copied SVG parts: one component reads the brand's frozen parts and draws them all. This supersedes [ADR 0034](0034-every-page-is-warm-colour-icons-the-mascot-and-encouraging-words.md)'s "Redrawing the status icons to match the mascot. Rejected" bullet: the set is now the brand's, not a set hand-drawn inside this app.

## Decision

> `Icon.svelte` draws every icon from `@trajectonomics/brand/current/icons.mjs` in an `svg` with `viewBox="0 0 24 24"` and `fill="currentColor"` and no stroke attributes. Accent is opt-in: navigation icons and the planner's Flow category icons opt in; state icons, Badges, page icon tiles and Card icons do not.

### One drawing, one name list

- `Icon.svelte` iterates the brand's parts (`path`, `rect`, `polygon`) into `<svelte:element>`. It keeps `aria-hidden="true"`, `focusable="false"` and the caller's `class`; a decorative icon beside a word never enters the accessibility tree.
- The name prop is the union of the Dashboard's names intersected with the brand's `IconName`: if a name the Dashboard uses is missing from the brand's set, the call no longer typechecks. `IconName`, `StateIconName` and `FlowIconName` stay the closed vocabularies of the pages that choose them; no SVG part lives in `apps/web`.
- The Lucide copies (`nav-icons*.ts`, `state-icons.ts`, `flow-icons.ts`, `person-icon.ts`) are deleted. `PersonIcon.svelte` draws the brand's `user` through `Icon.svelte`; `InfoTip.svelte` uses `info`; the hosted Demo's Feedback faces are their own inline Slab Cut drawing (an octagon face, square eyes, a mouth bar) because the set has no face icon.

### Accent opt-in

- `@trajectonomics/brand/icons.css` ships `.icon-accent-on .accent { fill: var(--ds-color-accent) }`, imported once with the other brand CSS in `src/styles/global.css`. Without the class an accent part is `currentColor`, like every other part.
- `NavIcon` adds `icon-accent-on`: the desktop sidebar and the phone's navigation drawer both paint one slab in the accent colour. `FullFlowCards` adds it to a Flow's category icon: the icon is ink with one accent part, not a fully accent-coloured glyph.
- A state stays one colour (design principles 4 and 9): `StateIcon` and `Badge` never opt in, so warning, ok and done read by shape as well as by colour. A page's icon tile in `PageFrame` and a `Card` icon are already drawn in the accent colour inside an accent tile or accent text, so they never opt in either.

## Consequences

- A brand change to a shape, a weight or the accent part reaches the Dashboard through the package build; there is no second copy to drift.
- A new Dashboard icon must exist in the brand set before it compiles, so the icon language stays closed-world.
- Icons rendered without `icon-accent-on` read fully in one colour, in every theme and on paper, including states and controls.
- OpenJot still draws its own icons from `@lucide/svelte` through npm; this change is only to the Dashboard's own drawings.
