# ADR 0010: The blog ships the warm cream light Theme

## Status

Accepted, 2026-12-08, on the owner's request. Supersedes
[ADR 0008](0008-the-blog-ships-the-dark-theme-only.md), and follows the Site's
[ADR 0048](https://github.com/trajectonomics/trajectonomics/blob/main/apps/site/docs/adr/0048-the-site-ships-a-warm-cream-light-theme.md).

## Context

The Site moved to the warm cream light Theme on 2026-12-07 (Site ADR 0048). On 2026-12-08 the owner
asked for every page to use it. ADR 0008 kept the blog on the dark Theme, in every build, until the
blog moved in its own change. This is that change.

## Decision

- **Every page writes `data-theme="light"`, in every build.** The layout imports only the brand's
  `light.css`, writes one `theme-color` from its `background` role with no `media`, and carries no
  Theme script.
- **The stylesheet imports only the light Theme CSS and declares `color-scheme: light`.** The dark
  import and the `[data-theme="dark"]` scheme block are gone.
- **The footer is the stage band.** It paints from the Theme's stage roles, as the Site's footer
  does, so it reads as one dark band on cream.
- **A Post cover keeps its own dark sky.** A cover is a raster illustration that carries its own
  ground, so it reads on cream as a card. `bun run cover` still paints the title from the brand's
  dark roles, and this change re-renders no cover. The in-post figures are opaque images that keep
  their own ground.
- **The evidence is one light pass.** `bun run screenshots` writes `docs/screenshots/light/`. The
  committed `dark/` folder stays as evidence from before this record and is not regenerated.

## Consequences

- A dark device now sees the light blog, as it sees the Site.
- Restoring the dark Theme later means a new record and rebuilt paints, not flipping a constant.
