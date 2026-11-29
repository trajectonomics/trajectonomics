---
status: accepted
---

# Year or Month is one toggle in the top bar

Cash flow used to keep its Year / Month control beside its title, with the length of the span in `?cash=month` ([ADR 0036](0036-cash-flow-reads-reporting-years-and-months.md)). The viewing date's menu sits in the top bar ([ADR 0039](0039-the-viewing-date-is-one-searchable-menu-in-the-top-bar.md)), so the two controls that answer "when, and how long" now sit together there. Separately, the built-in Demo shipped the months of its first year only: a month later than that drew a red refusal no one understood. Shipping every year would add about 5 MB to each download, so the refusal becomes a quiet note with a way forward (owner, 2026-11-29).

## Decision

> The top bar's Year / Month toggle writes `?span=year`; Month is the default and leaves the parameter out. Only Cash flow honours it. In Year view the viewing date's menu picks a Reporting year instead of a month. The built-in Demo answers a month it does not hold with a quiet note and a link to the Year view, never a red alert.

### The toggle

- `src/lib/view/viewing-date/span.ts` owns the Span vocabulary: `Span`, `spanOf`, `spanParam`, `SPAN_PAGES` and `usesSpan`. "Span" is [ADR 0036](0036-cash-flow-reads-reporting-years-and-months.md)'s own word. The old `?cash=` is ignored from now on, and no link rewrites it.
- The root layout derives the Span and the effective Reporting-year start from the address and the viewer's setting, and passes a `spanControl` to the top bar. `ShellTopBar` renders `SpanToggle`, a compact `SegmentedControl` named `span`, legend "View by", options Year and Month, left of the viewing-date menu.
- Switching the toggle writes only `span`. The month in `?at=` stays, and the view shows the span that holds it. Overview, Net worth, Withdrawals, Estate and Tax show no toggle and ignore `span`; Tax stays in tax-year mode ([ADR 0039](0039-the-viewing-date-is-one-searchable-menu-in-the-top-bar.md)) and never reads it.
- At 360 px the header wraps: the toggle and the menu share a second row, the toggle to the left, with `max-sm:order-last max-sm:w-full max-sm:justify-end`. From 640 px they sit inline. Pages without the toggle keep their layout. Printing hides the whole top bar.

### The year menu

- `ViewingMode` gains `year`. `viewingModeOf(path, span)` names Cash flow's mode in Year view; the menu builder's year branch uses `reportingYearChoices`, `reportingYearClosed` and `reportingYearMatches` in `src/lib/view/viewing-date/reporting-year.ts`. The menu lists Reporting years only, from the As-of's year to the horizon's, with the As-of's first as "This year" under the heading "Years" (ADR 0036 §1).
- The words are the year's number from January, or both years it touches ("2026–27") for another Year start. Its detail names the months it covers, clamped to the viewing range. A year outside the range is dropped. Picking the year holding the As-of writes the As-of month so `atParam` leaves `?at=` out; any other year writes that year's last month, clamped to the range. A typed four-digit year jumps to it, a typed month to the year holding it, and other text filters the words and the months.
- The printed header says "Viewing 2027" in Year view; month mode keeps ADR 0033's "Viewing Jun 2030".

### The Demo note

- `BreakdownReply` gains `notInDemo`. The loopback transport returns it instead of the old refusal for `?demo=1`; the tab's cache holds `{ status: "notInDemo" }` and never retries it. The hosted twin never returns it: its static files hold every year's months (ADR 0036 §4).
- `readBlock` carries the kind through, and `CashFlowReadNotice` draws it as a muted box — `rounded-lg border border-border bg-muted/40 p-4`, with **no** `role="alert"` — holding the sentence "The demo has months up to Dec 2026. Your own plan shows every month." and a link "See 2027 as a year →" to `/cash-flow/?span=year` through `SiteLink`, which keeps `at` and `demo`. The month in the sentence is the run's last month span; the link opens the year of the month on screen, or the first year after the Demo's if that is later. With no months at all the box says "The demo has no months to show here." and has no link.
- `demoMonthsNote` in `src/lib/view/cashflow/demo-months.ts` builds the words and the link as a pure function of the run and the month; the component only places them. The GranularityControl component is deleted, and the hosted Fence keeps `input[type="radio"][name="span"]` on as a read control.

## Consequences

- The two controls that decide "when, and how long" are in one place, and the address still opens what a person saw.
- A person on the Demo who asks for a later month gets a next step instead of a refusal, and the hosted Demo keeps answering every year from its own files.
- Year mode's menu is about Reporting years, not tax years; Tax's menu is unchanged.
- About 5 MB is still left out of every download, and the loopback Dashboard still reads a month outside the first year only when it has a plan of its own.
