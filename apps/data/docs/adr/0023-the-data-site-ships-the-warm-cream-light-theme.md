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
- **The charts paint from the light Theme's roles, and plans in their published colours.** The plan
  charts (Log, Value, Limits) draw each plan in its colour from `plan-colour.ts`, or in the foreground
  when its mark is black; only the product page uses the chart roles. Text, gridlines, bars and rules
  take the foreground, muted, border and secondary roles.
- **A plan's published brand colour stays as data.** `plan-colour.ts` keeps each third-party mark's
  colour, as it did on the dark Theme. A plan whose mark is black uses the page's foreground role,
  which is dark on cream.
- **The chart's share image keeps reading the page's computed roles.** It has no Theme branch, so it
  draws the light Theme's roles.
- **The footer is the stage band,** as on the Site.

## Consequences

- A dark device now sees the light data site.
- On the cream ground the plan colours measure: Claude 2.92:1, Mistral 3.13:1 (2.89:1 on the
  secondary surface), Antigravity 3.68:1, Meta 4.89:1, and the foreground 16.4:1. Claude's and
  Mistral's are under the 3:1 WCAG 1.4.11 asks of a graphic. They stay as published: on the Log chart
  Claude's is the only solid line with circle markers, the legend names every plan, and the scatter
  labels its marks. Whether a lighter-ground variant is wanted is the owner's call.
- Text that painted in `destructive` or `accent` on cream fell under 4.5:1 ("never read" on Your data,
  the estimate tag); it takes the foreground now, and the dot, border or row tint carries the state.
- Restoring the dark Theme later means a new record and rebuilt paints, not flipping a constant.
