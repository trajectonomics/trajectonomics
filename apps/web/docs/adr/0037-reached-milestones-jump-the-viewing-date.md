---
status: accepted
---

# Reached Milestones jump the viewing date

The viewing date is one month in the address ([ADR 0033](0033-the-viewing-date-is-one-month-in-the-address.md)), and a Milestone is a date the plan reached ([ADR 0035](0035-a-milestone-is-added-and-edited-in-one-drawer-form-and-an-age-adds-the-household-write.md)). A person who wants to see the month "Car paid off" happened should not have to find it on the chart with the month picker. This ADR decides how the Dashboard offers that month, and how the Overview shows it.

## Decision

> Every page with the viewing-date MonthPicker offers a "Milestones" menu beside the two native selects whenever the plan states any Milestone, reached or not. It lists the selected plan's reached Milestones in date order as "label · Mon YYYY", then the unreached ones as "label · not reached", which stay focusable but cannot be picked. Picking one writes `?at=` for that milestone's month. The Overview marks each reached Milestone with a dot on the net-worth line and names them in text chips below the chart; dragging its marker snaps to a Milestone's month within 6 px. Keys never snap. All of it reads the selected plan's own projection, never a What-if lens.

### Where the dates come from

- The only input is `Projection.milestones[].date`, which `traj projection run` states. The month is that string cut to `YYYY-MM`; the text is `formatMonth` of the same string. Nothing is worked out from a balance, a horizon or a clock (web ADR 0002, ADR 0030), and no page formats its own date.
- `milestoneView(run)` already sorts reached rows by the CLI's date, keeping Scenario order on a tie, and lists the unreached rows apart. `milestoneJumps` gives each one the label from `itemLabel`: a name the plan's document states is plain text, and an id the CLI does not name is shown in code and marked `code` (ADR 0029, ADR 0032).
- `pickerJumps(snapshot, scenario)` uses `chooseScenario`, so an unknown plan gets the main one, then reads that plan's own `reads.projections[plan]`. A missing or failed read, no milestones table, or a table with no rows gives no menu and no dots. A What-if lens reruns the projection without a monthly read, so the Overview hides the marker, dots and chips while one is on.

### The menu beside the picker

- The picker is two native selects ([ADR 0033](0033-the-viewing-date-is-one-month-in-the-address.md)). A `<select>` cannot hold a menu of Milestones, so the button sits **before** them in the same `role="group"`, hidden in print with the rest of the picker. It is a menu button (`aria-haspopup="menu"`, `aria-expanded`), with the same field classes and focus ring as the selects and a small chevron.
- `MilestoneJumpsMenu` follows the plan switcher's pattern: `role="menu"` with `tabindex="-1"`, items with `tabindex="-1"`, ArrowUp, ArrowDown, Home and End through `menuTarget`, Escape closing and returning focus to the button, Tab closing without taking focus, and a click outside closing it. The button passes the `initialIndex` it chose, from one opener: a click, Enter, Space or ArrowDown on the closed button opens on the Milestone whose month is on screen, or the first item; ArrowUp opens on the last item. The current month carries `aria-current="date"`. After a pick the menu closes and focus returns to the button. Its id comes from `$props.id()` in the button, passed to the menu and used in `aria-controls`, so two pickers on one page cannot collide.
- Unreached items are `aria-disabled="true"`, never `disabled`: `menu.ts` skips disabled elements when moving focus, and a person using a screen reader must still hear which Milestones the plan did not reach. They stay in the arrow-key order and their click and Enter do nothing. The card is `max-w-[80vw] max-h-[70vh] overflow-y-auto` so a long Milestone name never scrolls the page sideways at 360 px and a long list stays on screen.

### The Overview's dots, chips and snap

- `MilestoneDots` draws one circle per reached Milestone month at the x of its month's stop and the y of the line in that month, from `lineYAt`. Two Milestones in one month share a single dot, keyed by month. A month with no row stating a value gets a 6 px tick at the plot's bottom instead. The SVG is `aria-hidden`, like the chart, so it adds nothing to the accessibility tree.
- `MilestoneChips` is the text form below the chart: one chip per reached Milestone, named "label, Mon YYYY" (two Milestones in one month share a dot but keep a chip each), with `aria-current="date"` on the month on screen and the primary border and secondary background through `aria-[current=date]:` classes. A name the document does not state shows in `<code>`, as the menu does. A click drops any marker draft and calls `setViewingDate`. They carry `data-milestone-chips`, which the hosted Demo's fence lists as a read control (ADR 0028), so they stay on there; the menu's items already sit inside `[data-viewing-date]`, which it lists. The chips print with the chart (`print:inline-block!`, which beats the print rule that hides every button), so the dots have names on paper. A name with no spaces wraps anywhere rather than widening the page. This is what a phone shows a person who cannot see the dots, as the browser's marker-label rule asks.
- The marker's month stops and the dots' month stops come from the same `MarkerStop` values, found by month, so a dot and the marker agree to the pixel. `milestoneStopsOf` groups the jumps by month in date order and carries every label in that month, so two Milestones landing together give one dot and one joined name. While a pointer is dragged, `snappedMonth` takes a Milestone's month when its x is within 6 px, choosing the nearest and, on a tie, the earlier one in date order. Otherwise it takes the nearest month as before. Keyboard moves call `markerKey` and never snap.
- The rule's visible label stays `words.label`, the month's own words: a long Milestone name would scroll the page sideways on a phone. The chips name every Milestone, and the joined names go only into the slider's `aria-valuetext` and the rule's `title`.
- 6 px is the snap distance the issue set, about a fingertip's slop. While dragging it captures the months on either side of a Milestone: on the Demo's 350-month line a month is about 2.8 px wide at 1280 px and 0.9 px at 360 px, so about ±2 and ±7 months. Those months stay reachable by the arrow keys, the month and year selects, and the chips, and keys never snap. A dot and a finger on it therefore select the same month.

## Considered options

- **A fourth native select inside the picker.** Rejected: it would list both months and Milestones in one control with no way to tell a plan event from a date, and the picker would no longer be two selects ([ADR 0033](0033-the-viewing-date-is-one-month-in-the-address.md)).
- **A chip or link instead of a menu button.** Rejected: four reached Milestones would crowd the title on a phone, and the picker group already owns the viewing date's controls.
- **Computing a Milestone's month from its criteria or the horizon.** Rejected: `traj` states the reached date, and the Dashboard only reads it (ADR 0002).
- **Marking Milestones from the What-if run.** Rejected: the line under a lens is the lens's, and the Overview already hides its marker there ([ADR 0033](0033-the-viewing-date-is-one-month-in-the-address.md)).
- **Snapping the keyboard's arrow moves too.** Rejected: a key names a month to move by, not a pointer position, and jumping past a Milestone would make the arrow's step unpredictable.
- **A wider snap such as 12 px.** Rejected: it doubles the months a drag cannot land on, to about ±14 at 360 px, more than a year either side.

## Consequences

- Every viewing page gains one control whenever the plan states any Milestone, reached or not; an unreached one can be heard but not picked. A plan with no Milestones at all has no button, because `pickerJumps` returns null, so its picker is unchanged.
- The Snapshot gains no read: the menu and the dots reuse `reads.projections`, which the viewing pages already hold.
- An unreached Milestone is announced but inert; a screen reader reaches it with the arrow keys and hears "not reached".
- A change to a Milestone's date changes the menu, the dot and the chip together, because all three read the same projection row.

## Superseded in part by [ADR 0039](0039-the-viewing-date-is-one-searchable-menu-in-the-top-bar.md)

The "Milestones" menu beside the MonthPicker is gone: the reached Milestones are choices in the top bar's one Viewing date menu, and an unreached one is left out. The Overview's dots, chips and 6 px snap stay as decided here.

## Owner follow-up (2026-12-01)

The chips under the Overview chart also name the two flags the chart draws: "Stop work" (or "Runs out" for a plan that runs out) at the stop date, and "Plan ends" at the run's horizon. Each is a chip that jumps the viewing date like a reached Milestone. A flag outside the viewing range, or one whose label and month a reached Milestone already states, is left out. The dots, the marker's Milestone months and the 6 px snap still read the reached Milestones only. Because the list now holds more than Milestones, its accessible name is "Dates on the chart".
