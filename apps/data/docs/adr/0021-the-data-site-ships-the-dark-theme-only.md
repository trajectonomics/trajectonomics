# ADR 0021: The data site ships the dark Theme only

## Status

Superseded by [ADR 0023](0023-the-data-site-ships-the-warm-cream-light-theme.md) on 2026-12-08: the data site ships the warm cream light Theme only.

Accepted, 2026-12-01. Supersedes
[ADR 0017](0017-production-ships-the-dark-theme.md) and follows the Site's
[ADR 0043](https://github.com/trajectonomics/trajectonomics/blob/main/apps/site/docs/adr/0043-the-site-ships-the-dark-theme-only.md).

## Context

ADR 0017 forced the dark Theme in production but kept both Themes in a preview build so the light
Theme stayed renderable and capturable. The owner retired that on 2026-12-01: every app except
OpenJot shows the dark Theme only, in every build and on every device.

## Decision

- **Every page writes `data-theme="dark"`, in every build.** `src/lib/themes.ts` and its build-mode
  resolution are deleted; the layout imports only the brand's `dark.css`, writes one `theme-color`
  from its `background` role with no `media`, and carries no Theme script.
- **The stylesheet imports only the dark Theme CSS and declares `color-scheme: dark`.** The light
  import and the `[data-theme="light"]` scheme block are gone.
- **The chart's share image keeps reading the page's computed roles.** It has no Theme branch: the
  roles it reads are always the dark Theme's.

## Consequences

- A light device now sees the dark data site in preview and `astro dev` too, matching the Site, the
  blog, auth and the desktop app.
- Restoring the light Theme later means rebuilding the Theme script and paints, recorded in a new
  ADR, not flipping a constant.
