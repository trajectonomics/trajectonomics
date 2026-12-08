# ADR 0023: The data site ships the warm cream light Theme

## Status

Accepted, 2026-12-08, on the owner's request. Supersedes
[ADR 0021](0021-the-data-site-ships-the-dark-theme-only.md), and follows the Site's
[ADR 0048](https://github.com/trajectonomics/trajectonomics/blob/main/apps/site/docs/adr/0048-the-site-ships-a-warm-cream-light-theme.md).

## Context

The Site moved to the warm cream light Theme on 2026-12-07 (Site ADR 0048). On 2026-12-08 the owner
asked for every page to use it. ADR 0021 kept the data site on the dark Theme, in every build, until
the data site moved in its own change. This is that change.

## Decision

- **Every page writes `data-theme="light"`, in every build.** The layout imports only the brand's
  `light.css`, writes one `theme-color` from its `background` role with no `media`, and carries no
  Theme script.
- **The stylesheet imports only the light Theme CSS and declares `color-scheme: light`.** The dark
  import and the `[data-theme="dark"]` scheme block are gone.
- **The charts paint from the light Theme's roles.** Series take the chart roles; text, gridlines,
  bars and rules take the foreground, muted, border and secondary roles. Nothing in a chart names a
  colour of its own, except a plan's mark colour below.
- **A plan's published brand colour stays as data.** `plan-colour.ts` keeps each third-party mark's
  colour, as it did on the dark Theme. A plan whose mark is black uses the page's foreground role,
  which is dark on cream.
- **The chart's share image keeps reading the page's computed roles.** It has no Theme branch, so it
  draws the light Theme's roles.
- **The footer is the stage band,** as on the Site.

## Consequences

- A dark device now sees the light data site.
- On the cream ground the chart series measure 4.8 to 5.6:1 and the text 7:1 or better. The Claude
  plan's published orange measures 2.92:1, a little under the 3:1 WCAG asks for graphics. It stays
  as published; whether a lighter-ground variant is wanted is the owner's call.
- Restoring the dark Theme later means a new record and rebuilt paints, not flipping a constant.
