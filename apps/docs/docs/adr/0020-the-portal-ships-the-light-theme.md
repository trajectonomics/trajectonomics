---
status: accepted
---

# The Docs Portal ships the light Theme

On 2026-12-08 the owner moved the Docs Portal to the warm cream light Theme the Site ships
([site ADR 0048](../../../site/docs/adr/0048-the-site-ships-a-warm-cream-light-theme.md)). The Portal had
shipped the dark Theme only since 17 November 2026 (docs#89), when the owner reversed the light-only
decision. This record supersedes the **portal is dark only** bullet of
[ADR 0009](./0009-shell-spans-the-page-one-header-row-and-twentys-sidebar.md). The rest of ADR 0009 stands.

## Decision

- **The Portal ships the light Theme only.** Every build writes `data-theme="light"` on `<html>`. The theme
  provider forces `light` before any stored preference or the device's scheme is read, and the theme
  switch stays off, so no control chooses another Theme.
- **The browser's bar takes the light Theme's `background`.** The layout reads that one role from the
  brand's published light CSS, so no colour literal is written in the Portal. Its `theme-color` is the
  only one the page carries.
- **The seam states the light rendering mode.** `color-scheme: light` on `:root` gives a reader with
  JavaScript off the light scrollbars and form controls. The dark Theme's CSS is no longer imported.
- **Code blocks and pictures read on cream.** Shiki's light palette is the one a reader sees, and no
  picture the Portal draws is made for a dark ground.
- **The built-file check names the light Theme.** It requires `data-theme="light"` on every page, forbids
  the `dark` class on `<html>` and forbids a theme toggle.

## Considered Options

- **Keep the dark Theme.** Rejected: the Site moved to the warm light Theme, and the Portal shares the
  Site's header frame, so a dark Portal beside a cream Site reads as two products.
- **Ship light and dark, with a switch.** Rejected for the reason ADR 0009 gives for one Theme: a second
  code path that every built-file rule would have to judge in both modes.
- **Keep the dark CSS loaded, so a flip is one line.** Rejected: restoring the dark Theme is a new decision,
  as [site ADR 0048](../../../site/docs/adr/0048-the-site-ships-a-warm-cream-light-theme.md) says of the Site.

## Consequences

- The `THEME_NOT_LIGHT`, `THEME_DARK_CLASS` and `THEME_TOGGLE_PRESENT` built-file checks judge the light
  Theme. Their tests and the browser checks in `e2e/theme.e2e.ts` assert the light Theme with a dark device
  and a stored dark preference, which the forced Theme must still win.
- The visual evidence in `docs/screenshots/` is the dark look until someone regenerates it with
  `bun run screenshots:curated`.

## Amendment (2026-12-09): the highlighted search result takes the secondary ground

The search dialog's highlighted result takes the secondary ground, as the sidebar's active row does, with an inset ring on the ring role to mark it at 3:1, not the accent fill: the accent put the muted breadcrumb at 1.47:1 (trajectonomics#1502).
