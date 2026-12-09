---
status: accepted
---

# The Site ships a warm cream light Theme

The owner decided on 2026-12-07 that the Site moves to a warm cream light Theme. The new logo and a
less mass-market audience both point to a warmer, quieter page than the dark Theme that
[ADR 0043](./0043-the-site-ships-the-dark-theme-only.md) made the only look in every build. This
record supersedes ADR 0043 for the Site, and it sets the org home's hero to show both live apps
instead of the shader ground behind the copy.

## Decision

- **The Site ships the light Theme only.** Every build (`bun run build`, `bun run build:preview`
  and `astro dev`) writes `data-theme="light"`, with one `theme-color` at the light Theme's
  `background`, and `color-scheme: light`. There is no Theme selection, no toggle and no stored
  choice, as ADR 0043 already required of the dark Theme.
- **The brand's light Theme is cream and stone.** `packages/brand/brands/trajectonomics/light.ts`
  paints the Site's surfaces in a warm cream page with stone ink, and the primitives it reads from
  `packages/brand/src/tokens/primitives.ts` are the cream and stone ramps.
- **The other apps keep the dark Theme until each moves in its own change.** The blog, the docs,
  the data site and the Dashboard stay dark. Their records
  ([the blog](../../../blog/docs/adr/0008-the-blog-ships-the-dark-theme-only.md),
  [the data site](../../../data/docs/adr/0021-the-data-site-ships-the-dark-theme-only.md) and
  [auth](../../../auth/docs/adr/0005-the-auth-pages-ship-the-dark-theme-only.md)) still apply to them.
  > Amended 2026-12-08: the blog, the data site and auth moved to the light Theme in their own changes (blog ADR 0010, data ADR 0023, auth ADR 0011); the docs move in their own change, and the Dashboard keeps the dark Theme.
- **The org home's hero drops the shader ground.** The hero shows both live apps instead: the
  OpenRetire Dashboard in the right column, with the OpenJot phone in front of its lower-right
  corner. [ADR 0035](./0035-the-hero-is-the-live-demo.md) records the amendment.
- **The share card states the headline.** The organisation card's statement is the org home's
  headline in each Language, so the card and the page say the same thing.

## Considered Options

- **Keep the dark Theme and move only the hero.** Rejected: the owner asked for the Site's look to
  change with the logo, and a cream hero on a dark page reads as two designs.
- **Ship light and dark, with a toggle.** Rejected for the same reason ADR 0043 rejected a
  selection: it is a second code path that the built-file rules would have to judge in both modes,
  and the owner asked for one Theme.
- **Move every app to cream in this change.** Rejected: the blog, the docs, the data site and the
  Dashboard each have their own Theme machinery and their own visual baselines, so each moves in its
  own change.

## Consequences

- The Site's built-file rules and browser checks judge a light page. Their `data-theme`,
  `theme-color` and `color-scheme` assertions name the light Theme, and the contrast checks measure
  dark text on a light ground, which is polarity-free.
- The Site's visual baselines move with the Theme. CI's renderer regenerates them, as
  [`apps/site/AGENTS.md`](../../AGENTS.md) rule 6 describes.
- Restoring the dark Theme as the Site's look is a new record, not a flip of a constant.
