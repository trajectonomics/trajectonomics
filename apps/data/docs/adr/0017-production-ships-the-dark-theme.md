# ADR 0017: Production ships the dark Theme

## Status

Accepted, 2026-11-28. Follows the Site's
[ADR 0016](https://github.com/trajectonomics/trajectonomics/blob/main/apps/site/docs/adr/0016-the-site-ships-the-dark-theme.md).

Superseded by [ADR 0021](0021-the-data-site-ships-the-dark-theme-only.md) on 2026-12-01: every
build ships the dark Theme only, and the preview-light half of this record is deleted.

## Context

The data site resolved its Theme from the device in every build: the layout wrote
`data-theme="light"` as a fallback, an inline script read `prefers-color-scheme`, and the head
carried one `theme-color` per device scheme. The Site and the Docs Portal had already decided that a
production build ships one Theme, the dark one, so a light-mode phone saw a light data site beside a
dark Site.

The data site has no Language of its own: it is English-only, and a reader moves between `/data/`,
`/`, `/blog/` and `/docs/` on one host. Only the Theme needs to match.

## Decision

- **A production build ships one Theme: dark.** `bun run build` writes `data-theme="dark"` on every
  page, carries no Theme script, and states one `theme-color` of the dark Theme's background with no
  `media`. A light device sees the dark page, a dark bar and dark scrollbars.
- **Every other build ships both Themes and follows the device.** `bun run build:preview`,
  `astro dev` and the component tests resolve to `["light", "dark"]`: the page asks for `light`, the
  script follows the device before first paint, and the head paints one bar per device scheme. That
  keeps the light Theme renderable and unable to rot while it is deferred.
- **The Build Mode resolves the Theme, and nothing decides it at runtime in production.**
  `src/lib/themes.ts` holds the production Theme, the two preview Themes and `shippedThemes(mode)`;
  the layout and its browser-bar paints read it. `themeScript(themes)` returns `undefined` when one
  Theme ships, so no Program JavaScript chooses a Theme in production.

## Consequences

- The visible change is production's: a visitor on a light device now sees the dark data site, the
  same Theme as the Site and the Docs Portal.
- Restoring light as the production Theme is one constant, `PRODUCTION_THEME`.
- The committed evidence and any visual check capture from `bun run build:preview`, not from a
  production build, when they need the light Theme.
