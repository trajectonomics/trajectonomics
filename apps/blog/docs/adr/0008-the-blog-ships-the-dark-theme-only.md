# ADR 0008: The blog ships the dark Theme only

## Status

Superseded by [ADR 0010](0010-the-blog-ships-the-warm-cream-light-theme.md) on 2026-12-08: the blog ships the warm cream light Theme only.

Accepted, 2026-12-01. Supersedes the Theme half of
[ADR 0005](0005-the-blog-follows-the-shared-language-choice-and-ships-the-dark-theme.md), and
follows the Site's
[ADR 0043](https://github.com/trajectonomics/trajectonomics/blob/main/apps/site/docs/adr/0043-the-site-ships-the-dark-theme-only.md).

## Context

The blog followed the device's `prefers-color-scheme` in every build until ADR 0005 forced dark in
production and kept both Themes in a preview build so the light Theme stayed capturable. The owner
retired that on 2026-12-01: every app except OpenJot shows the dark Theme only, in every build and
on every device.

## Decision

- **Every page writes `data-theme="dark"`, in every build.** `src/lib/themes.ts` and its build-mode
  resolution are deleted; the layout imports only the brand's `dark.css`, writes one `theme-color`
  from its `background` role with no `media`, and carries no Theme script.
- **The stylesheet imports only the dark Theme CSS and declares `color-scheme: dark`.** The light
  import and the `[data-theme="light"]` scheme block are gone.
- **The evidence is one dark pass.** `bun run screenshots` writes only `docs/screenshots/dark/`.
  The committed `light/` folder stays as evidence from before this record and is not regenerated.

## Consequences

- A light device now sees the dark blog in preview and `astro dev` too, matching the Site, the data
  site, auth and the desktop app.
- Restoring the light Theme later means rebuilding the Theme script and paints, recorded in a new
  ADR, not flipping a constant.
