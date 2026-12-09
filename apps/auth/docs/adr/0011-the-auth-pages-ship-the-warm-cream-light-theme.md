# ADR 0011: The auth pages ship the warm cream light Theme

## Status

Accepted, 2026-12-08, on the owner's request. Supersedes
[ADR 0005](0005-the-auth-pages-ship-the-dark-theme-only.md), and follows the Site's
[ADR 0048](https://github.com/trajectonomics/trajectonomics/blob/main/apps/site/docs/adr/0048-the-site-ships-a-warm-cream-light-theme.md).

## Context

The Site moved to the warm cream light Theme on 2026-12-07 (Site ADR 0048). On 2026-12-08 the owner
asked for every page to use it. ADR 0005 kept the auth pages on the dark Theme, in every build, until
they moved in their own change. This is that change.

## Decision

- **Every page writes `data-theme="light"` and carries no Theme script.** The layout's `<html>` names
  the light Theme directly, and `themeRole` reads its `background` role for the one `theme-color`,
  with no `media`.
- **The stylesheet imports only `light.css` and declares `color-scheme: light`.** The dark import and
  the `[data-theme="dark"]` scheme block are gone.
- **The browser checks run axe on a light device and prove the Theme is static on a dark one.** The
  axe pass, in both languages and at both widths, runs on a light device. One check sets a dark device
  and expects `data-theme="light"`. The screenshots are captured on a light device.

## Consequences

- A dark device now sees the light auth pages, as it sees the Site.
- A Theme a page cannot switch is a static attribute, as ADR 0005 noted: it proves nothing about the
  inline scripts' hashes, which the page's own script and the console's violation check carry.
- Restoring the dark Theme later means a new record and rebuilt paints, not flipping a constant.
