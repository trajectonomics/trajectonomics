---
status: accepted
---

# OpenJot draws the brand's own Slab Cut icons

The owner decided on 2026-11-30 that the organisation ships one icon language of its own, so the
brand's 103 Slab Cut icons replace the prebuilt third-party set OpenJot used before. The decision
and the drawing rules live in [packages/brand ADR 0007](../../../../packages/brand/docs/adr/0007-the-brand-owns-its-own-icon-set.md).

## Decision

- **One component draws every icon.** `src/lib/components/Icon.svelte` reads the frozen map at
  `@trajectonomics/brand/current/icons.mjs` and renders each element inside an `<svg viewBox="0 0 24 24" fill="currentColor">`.
  The parts are fill-only; no app supplies stroke attributes or imports an SVG. `name` is a brand
  `IconName`, `class` carries the existing size and colour utilities, and an optional `label` gives
  an icon-only control `role="img"` plus `aria-label` (otherwise the icon is `aria-hidden` and
  always `focusable="false"`).
- **Old category keys keep working.** Categories store an icon key in user data, so
  `src/lib/categoryIcons.ts` maps every key the old component handled to a brand name (for example
  `gamepad-2` → `gamepad`, `home` → `house`) and falls back to `circle` for an unknown key. The map
  is pinned by `tests/unit/category-icons.test.mjs`, including the fallback. Category icons stay one
  colour: they sit on the category's own colour, so no accent is painted on them.
- **OpenJot never turns the accent on.** Every icon is one colour, so the accent part stays
  `currentColor`. On the bottom navigation the tab's own colour (`--nav-active`) already marks the
  active tab: an accent on every tab would mark inactive tabs in the brand colour, and on the active
  tab it would vanish into the same colour (review of #1084). Spin and bounce animations and every
  size and colour class stay where they were.
- **The dependency is gone.** The old third-party icon package leaves `package.json`, `bun.lock`
  and the bundled third-party notices, so the app ships no third-party icon code or licence.

## Consequences

- A white-label brand can swap the whole icon language by changing its own folder; OpenJot's
  import path and component do not move.
- The icons differ visually from the old ones: the brand draws filled slabs on a baseline rather
  than rounded strokes. The before and after screenshots in `docs/screenshots/slab-icons/` show
  Home, Summary and Settings at 360 px in light and dark (`../screenshots/slab-icons/`).
- The `bun run test:screenshots` baselines are regenerated from the CI runner's
  `screenshot-baselines` artifact, as the workflow describes, because the icons changed on purpose.
- Wallet badges are not icons: each bank or wallet app gets its own drawing in
  `src/lib/walletMarks.ts` ([ADR 0010](0010-wallet-badges-are-our-own-drawings.md)).
