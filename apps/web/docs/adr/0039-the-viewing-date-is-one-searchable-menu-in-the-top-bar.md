---
status: accepted
---

# The viewing date is one searchable menu in the top bar

The viewing date sets where a person stands on the line the top bar's plan switcher picks ([ADR 0033](0033-the-viewing-date-is-one-month-in-the-address.md)). Until now a page that used it drew two native selects and a Today button at the right of its title, and the Overview drew a draggable marker on its chart. The owner asked for one control in the top bar that a person can search by typing a month or a year, or open to choose a date the plan already states.

## Decision

> The viewing date is set from one searchable combobox in the top bar on every page in `VIEWING_PAGES`. Its popup lists Today, New year, Stop work, the reached Milestones and the plan's run-out; a person can instead type a month, a month and a year, or a bare year. It replaces ADR 0033's month picker and its Today button. The Overview's draggable chart marker stays until a follow-up changes the chart.

### The menu

- Each choice carries the month it sets, already inside the viewing range. A named month outside the range is left out; a typed month is clamped when it is read. Writing the As-of month removes `?at=`, so the address keeps the ADR 0033 rule.
- **Today** shows the As-of month. **New year** shows January of the next year, when that month is still inside the range. **Stop work** uses the selected plan's reachable focus date, when it has one. Each reached Milestone uses the name the plan's document states. **Plan runs out** uses the run-out date, when the plan has one.
- The text input is an editable combobox with an ARIA listbox popup: Arrow keys move the active choice, Enter picks it (or the first match), Escape and Tab close without picking, and a pointer press picks without blurring the input. Closed, it shows the month's short label, with "· today" on the As-of month.
- `src/lib/view/viewing-date/jump.ts` holds the choices and the typed-date parser as pure functions over the Snapshot, the plan and the range: no `Date`, no I/O, no money arithmetic. `src/components/shell/ViewingDateMenu.svelte` renders the combobox; `ViewingDateOptions.svelte` renders its list.

### Where it sits

The root layout builds the prop only when the Snapshot is ready and `usesViewingDate(routePath(page.url.pathname))` is true. `ShellTopBar` renders it to the right of the plan button, in the same flex row at a phone's width. The page components keep reading `?at=` for their figures; they no longer own a control. Cash flow keeps its Year / Month control beside the page's title. Print keeps ADR 0033's "Viewing …" line and hides the menu. On the hosted Demo the Fence keeps the input and the list choices on, because they only set the address (ADR 0028).

### Tax year mode (2026-11-29)

Tax is per year, so on `/tax/` only the menu picks a **tax year**; every other page keeps months. `viewingModeOf` in `src/lib/view/viewing-date/pages.ts` names the mode from the path. The years are the selected plan's `reads.projections[plan]` tax years, narrowed to the first Levy and to the Return `?return=` names for a separate filing, deduplicated by `from`. A plan with no tax years falls back to month mode.

The menu component does not know the mode: it receives the closed label and the matcher from `viewingMenuFor`, both built by pure functions in `src/lib/view/viewing-date/tax-year.ts`.

- The year holding the As-of month comes first, labelled "This tax year"; the others follow in date order, labelled by the CLI's period words. Each writes the last month the Tax page shows it for (a 6 Apr – 5 Apr year writes March, because the page shows the next year in the April they share), except the year the page shows at the As-of, which writes the As-of month so `atParam` leaves `?at=` out. Years whose month is outside the range are dropped.
- A typed four-digit year picks the year that starts in it, else the one that ends in it, and that year is not listed twice. A typed month picks the year holding it. Both show as "Go to Tax year X" and write that year's month. Other text filters the labels and dates; text matching nothing offers nothing.
- The closed input reads the year's period words ("2030"), plus " · this year" when the page shows that year at the As-of. The page's heading already says Tax, and the short words keep the Plan button whole on a 360px phone. A month outside the years reads the nearest year, as ADR 0033's `periodFor` says.

## Owner decisions for the Overview follow-ups (2026-11-29)

Two follow-up pull requests change the Overview chart after this one. The owner decided:

1. The big label and the accent dot follow the viewing date, and the Overview opens on the As-of month. The stop-work date becomes a small flag on the line. Nothing on the chart is a link.
2. The Overview cards with a dated answer — Net worth, Accounts for past months, Tax and Spending in retirement — follow the viewing date. Chance, Estate, Projection and Tax you could save stay whole-plan.

ADR 0033's marker and its "Overview cards do not move" rule are superseded on those points by these decisions; this pull request only moves the control, and leaves the chart as it is.

## Consequences

- One control is in the same place on every date-using page, so a person does not hunt beside a title for it.
- The typed forms are `2035-05`, `2035/5`, `5/2035`, `May 2035`, `Sep 2035`, `2035 May` and a bare `2035` (January of it), case-insensitive and trimmed.
- The Demo's choices come from its own Snapshot: its reached Milestones are "Car paid off" and "10M net worth", and `retire-early` adds "Plan runs out".
- A named choice the range no longer holds is dropped rather than clamped, so it never silently means another month.

## Overview follow-up (2026-11-29, round 2)

The owner reviewed the chart that round 1 changed and decided:

1. **Stop work is a flag only.** The dashed stop rule, its circle and the boxed chip go. The same pennant as the end-of-plan flag stands on the line at the stop, in the accent for a reachable plan and in the foreground for a run-out, with the unchanged words beside it in the flag year's type. When the viewing month is the stop month the words are left out, because the big label already names it; the pennant stays. The flag remains `aria-hidden`.
2. **The accent area moves with the viewing date.** The accent fill starts at the viewing x, on the interpolated point, and covers every run right of it; one subpath per history run keeps a gap open. The future part left of x keeps the faint foreground fill, history gets none, and the line colours still split at the stop. Without a viewing marker, or when there is no stop (an unreachable plan), the chart keeps its old phase areas.
3. **Landing is today.** With no `?at=` the Overview shows the As-of month, and the brand link drops `at` so a trip home lands there too. A `withSearch` caller may name parameters to drop; `SiteLink` passes them through and `SiteBrand` uses it only for `at`.

## Owner follow-up (2026-12-01)

The menu always opens at the top of its list. It no longer scrolls the list to the month or tax year on screen: the owner asked for it to start at Today every time, in every mode. The keyboard effect that keeps the active option in sight when the arrow keys move it stays.
