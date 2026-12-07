---
status: superseded by ADR 0047
---

# Every build ships the dark Theme only

Superseded for the Site by [ADR 0047](./0047-the-site-ships-a-warm-cream-light-theme.md) on 2026-12-07: the Site ships the warm cream light Theme only.

[ADR 0016](./0016-the-site-ships-the-dark-theme.md) forced the dark Theme in production, but a
preview build, `astro dev` and the component tests shipped both Themes and followed the device, so
the light Theme stayed renderable and capturable while it was deferred. The owner retired that
half of the decision on 2026-12-01: every app except OpenJot shows the dark Theme only, with no
Theme selection, on every device and in every build.

## Decision

- **Every build ships one Theme: dark.** `bun run build`, `bun run build:preview`, `astro dev` and
  the component tests all write `data-theme="dark"`. No Build Mode resolves a Theme, no script
  decides one at runtime, and there is no toggle and no stored choice.
- **The multi-Theme machinery is deleted, not left dormant.** `src/lib/design/shipped-themes.ts`
  holds the one `SITE_THEME` and `isShippedTheme`; `theme-script.ts` and its test, `PREVIEW_THEMES`,
  `shippedThemes(mode)`, the per-scheme `theme-color` paints and the light Theme's stylesheet
  import are gone. The one remaining paint is the dark Theme's `background`, with no `media`. The
  stylesheet imports only `dark.css` and declares `color-scheme: dark` under
  `[data-theme="dark"]`; the light `color-scheme` block is gone. `buildMode` stays only because the
  owner-placeholder rule still reads it.
- **The built-file rules hold every build, not one mode.** A page's `data-theme` must be the
  shipped Theme and a Theme the published CSS defines; it must carry exactly one `theme-color` with
  no `media`, at the published `background`; its stylesheet must state `color-scheme: dark` and
  carry the shipped Theme at the published values; and no page, script or stylesheet a page loads
  may name `prefers-color-scheme`. `bun run check` still scans a preview build and then a
  production build, so both modes are judged against the same rules.
- **The evidence is one dark pass.** The browser checks set a dark device, and one check sets a
  light device and expects `data-theme="dark"`, which is the forcing a visitor can see. Screenshot
  scripts capture a single dark set.
- **The other apps follow in their own records.** [The blog](../../../blog/docs/adr/0008-the-blog-ships-the-dark-theme-only.md),
  [the data site](../../../data/docs/adr/0021-the-data-site-ships-the-dark-theme-only.md) and
  [auth](../../../auth/docs/adr/0005-the-auth-pages-ship-the-dark-theme-only.md) delete the same
  machinery, and the desktop app's window and loading page are dark only.

## Considered Options

- **Keep shipping both in preview, as ADR 0016 did.** Rejected: the owner asked for one Theme in
  every build on every device, so the light Theme is no longer deferred for these apps and the
  evidence that captured it is not worth a second code path.
- **Keep the Theme script and pin it to dark.** Rejected: a script that decides nothing still costs
  Program JavaScript, needs a CSP hash, and leaves a `prefers-color-scheme` query for the
  device-scheme rule to catch.
- **Keep `PREVIEW_THEMES` and the Build-Mode resolution for a future return of light.** Rejected:
  dead flexibility that a rule could stop guarding. Restoring light is a deliberate rebuild of the
  script, paints and rules, recorded in a new ADR.
- **Delete the light Theme from the brand package.** Rejected: `packages/brand` keeps publishing it
  and other consumers use it; this record only decides what these apps ship.

## Consequences

- A light device now sees the dark Site in preview and in `astro dev`, not only in production. The
  `theme-color` bar is `#0a0a0a` everywhere, and the scrollbars are dark everywhere.
- `[data-theme="dark"]` styles that were dormant outside production, such as
  `src/styles/blast.css`'s hero pixel opacity, are now the only look in every build.
- The automated visual baselines do not move: they judge a production build, which was already
  dark, with the device in light. The committed `docs/screenshots/` keep their light-device
  captures as historical evidence, but a new capture is dark only.
- Restoring the light Theme later means rebuilding the deleted script, paints and rules, not
  flipping a constant; that is the cost of removing the second path.
