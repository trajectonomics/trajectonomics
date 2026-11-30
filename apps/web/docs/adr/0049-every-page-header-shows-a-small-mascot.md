---
status: accepted
---

# Every page header shows a small mascot

The owner decided on 2026-11-30 that the brand's mascot — the cream robot — should be seen on every Dashboard page, to make the product cuter. [ADR 0034](0034-every-page-is-warm-colour-icons-the-mascot-and-encouraging-words.md) is amended: the page header joins the named moments where the mascot appears, and none of that ADR's rules are broken.

## Context

ADR 0034 already draws the mascot at named moments and holds it to three rules: at most one per screen, never beside bad news, and never in print. The Dashboard is the one place a person sees the robot rarely, because most pages hold figures and so offer no moment. The header beside a page's title is a moment every page has.

## Decision

> Every ready page shows one small mascot in its header. It sits alone in the top-right corner of the page header, so the title, the page's actions and its viewing control wrap to its left and never run under it. It is decoration: `alt=""`, `aria-hidden="true"`, no pointer or focus, and `print:hidden`.

- `pageMascot(path)` chooses one pose per page from a closed map, with a child page taking its parent's pose and an unlisted page falling back to `peek`. Home and Health return `null`: Home already draws its `hello` greeting through PageFrame's `leading` snippet, and Health draws its own `chart` mascot when every check passes.
- `PageFrame` draws the pose at `sm` (40px) only, after the `<h1>`, and only when the figures are ready, so the loading text, the first run's `wave` and the invalid alert never sit beside it. It marks the image with `data-page-mascot` and the page with `data-page-frame`.
- One base CSS rule in `src/styles/base.css` (imported by `global.css`) keeps ADR 0034's rules true: when the page body shows its own mascot (an `EmptyState`'s `open` or `GuidedSaved`'s `wave`) or a `role="alert"`, the header's mascot steps aside. `browser/focus-point.ts` still finds at most one drawn mascot per screen, and the image never prints.

## Considered alternatives

- **Replacing the page icon tile with the mascot.** Rejected: it would lose the navigation's icon on the page, which marks where a person is; the mascot sits beside the title and the tile stays.
- **Drawing the mascot at `md`.** Rejected: a medium robot competes with the page's focus point, which ADR 0034 reserves for figures and empty states. `sm` reads as a small companion, not an answer.

## Consequences

- Every page of the Dashboard and its Demo shows the same small robot, with one pose chosen to suit the page.
- A new pose needs an entry in `MASCOT_POSES` and its file in the brand package; a new page gets `peek` until it is added to the map.
- Home and Health keep their own moments, and a page with a body mascot or an alert shows no header mascot, so the "at most one, never beside bad news" rule holds on every screen.
