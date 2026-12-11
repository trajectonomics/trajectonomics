---
status: superseded in part by [ADR 0055](0055-the-dashboard-is-light-only.md) (the dark-only Theme)
---

# The Dashboard is full width and dark only

The owner decided on 2026-12-01 that the Dashboard should use the whole window and show one Theme. The
page had been a centred column capped at 1152px (`max-w-6xl`), which left a wide screen half empty, and
it offered a Theme switch on Settings → Display beside a `prefers-color-scheme` listener and a script in
`app.html` that set `data-theme` before the first paint. The switch, the listener and the script all go.
This record supersedes the Theme switch and the two-theme browser checks of
[ADR 0026](0026-a-headless-browser-checks-the-demo-at-phone-width-and-in-print.md); the rest of that
record stands.

## Decision

- **The Dashboard is full width.** The shell's frame (the top bar, the What-if bar, the status line, the
  footer and the hosted notice) loses `mx-auto max-w-6xl` and keeps `w-full` and the horizontal padding, so
  every page uses the window. Charts already measure their own container at a fixed height, so they only
  get wider. The first-run screens under `/start/`, the drawers, the popovers and prose keep their own
  widths. Settings → Display keeps its controls in a `max-w-md` block so a switch or a select does not
  stretch across the window. The wide flow diagram stops at `max-w-5xl` and sits in the middle of its box,
  because it scales through its `viewBox` and would otherwise grow its height and labels with the window.
  The Overview's summary is three columns under the one-plan MVP, with Accounts across the row under them.
- **Settings sits at the bottom of the sidebar.** The navigation is a flex column that fills the sidebar's
  remaining height, and its last group — Settings, in both `MVP_NAV_GROUPS` and `FULL_NAV_GROUPS` — is
  pushed down with `mt-auto`. The order of the groups does not change. A sidebar too short for its
  contents scrolls, and nothing overlaps. The same rule holds in the phone drawer.
- **The dark Theme is the only Theme.** `src/app.html` states `data-theme="dark"` on `<html>`, one
  `theme-color` of `#0a0a0a` with no media query, and the manifest states the same colour. The inline
  script that chose a Theme before first paint is gone, and so are `Theme`, `THEME_KEY`, `parseTheme`,
  `resolveTheme`, `preferences.theme`, `setTheme`, `prefersDark`, `applyTheme` and the
  `prefers-color-scheme` listener. A stored `traj.theme` is ignored: the page is dark on every device,
  whatever the system asks and whatever was stored earlier. `global.css` imports the brand's `dark.css`
  and not `light.css`; `dark.css` resolves every role of the Semantic Token Contract, so nothing is lost.
- **Print stays black on white.** The `@media print` block in `global.css` still pins the light palette on
  paper, on `:root` and `[data-theme="dark"]`. `base.css` states only `color-scheme: dark` for the screen.
- **Secondary controls are transparent.** Controls that filled with `bg-card` looked like the page in the
  light Theme and like a second filled action in the dark one, so they take `bg-transparent` and keep their
  border: a focus point still shows one primary action.
- **The browser checks run once, in the dark Theme.** `browser/demo.ts` loses `Theme` and `THEMES`, and
  every spec opens each page once. One check emulates `colorScheme: "light"` and stores `traj.theme=light`
  before the load, and asserts the page still states `data-theme="dark"` with the dark background.

## Consequences

- A page is laid out to the window, so a control that was comfortable in a 1152px column must say how wide
  it may grow. A chart that grows through its aspect ratio is a layout fault at a wide window, which the
  browser checks cover at 1280px and a person walks at 1920px.
- The Theme preference and its storage key are gone; a value left in `localStorage` changes nothing and is
  never read.
- The light Theme's CSS is no longer loaded. The Semantic Token Contract states every role in `dark.css`,
  so a component that uses a role is unaffected; one that hard-codes a light colour would now stand out.
- The browser suite opens each page once instead of once per Theme, so it takes about half as long, and
  its screenshots lose their per-theme folders.
