# ADR 0005: The auth pages ship the dark Theme only

## Status

Superseded by [ADR 0011](0011-the-auth-pages-ship-the-warm-cream-light-theme.md) on 2026-12-08: the auth pages ship the warm cream light Theme only.

Accepted, 2026-12-01. Follows the Site's
[ADR 0043](https://github.com/trajectonomics/trajectonomics/blob/main/apps/site/docs/adr/0043-the-site-ships-the-dark-theme-only.md).

## Context

The auth pages answered the device: `<html>` carried `data-theme="light"` as a fallback, an inline
script read `prefers-color-scheme` and rewrote the attribute on every change, and the head carried
one `theme-color` per device scheme. The owner decided on 2026-12-01 that every app except OpenJot
shows the dark Theme only, in every build and on every device.

## Decision

- **Every page writes `data-theme="dark"` and carries no Theme script.** `src/lib/themes.ts` is
  deleted, and the layout's `<html>` names the dark Theme directly.
- **One `theme-color`, from the dark Theme's `background`, with no `media`.** The stylesheet imports
  only `dark.css` and declares `color-scheme: dark`; the light import and scheme block are gone.
- **The inline hash list still covers every inline script.** Removing the Theme script does not
  remove the header's Language-menu script, so `scripts/build-headers.ts` keeps hashing what the
  built pages carry and the CSP still allows no `'unsafe-inline'`.
- **The browser checks run axe on a dark device.** One check sets a light device and expects
  `data-theme="dark"`, and the screenshots are captured on a dark device.

## Consequences

- A light device now sees the dark auth pages in preview and `astro dev` too, matching the rest of
  the platform.
- A Theme that a page cannot switch is a static attribute: it no longer proves that an inline
  script's CSP hash matched. The page's own script and the console's violation check carry that
  proof instead.
