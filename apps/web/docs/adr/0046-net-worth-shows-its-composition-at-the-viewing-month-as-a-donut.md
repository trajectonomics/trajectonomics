---
status: accepted
---

# Net worth shows what you own and owe at the viewing month as a donut

[ADR 0033](0033-the-viewing-date-is-one-month-in-the-address.md) gives Net worth a figure for the month in `?at=`. PR #1058 drew a stacked area over time beneath it; the owner (2026-11-29) asked instead for a pie or treemap of that one month: what you own, what you owe, and the difference between them as net worth. This ADR supersedes the chart #1058 built and keeps [ADR 0038](0038-a-future-month-on-net-worth-shows-the-accounts-at-its-plan-year-end.md)'s year-end rule for a future month.

## Decision

- **The picture is a donut at the viewing month, not a history.** A full circle is the larger of what you own and what you owe. A money string becomes a number only through `toChartNumber`, to place an arc; no figure is added, subtracted or rounded ([ADR 0002](0002-the-cli-is-the-only-source-of-figures.md)).
- **The outer ring is what you own.** The three largest assets take chart-1, chart-2 and chart-3, by placement value and then by name. Later assets join "Other assets" in muted ink.
- **The inner thin ring is what you owe.** Each debt is hatched with the chart-4 pattern already used on the Dashboard, on the same angle scale. The rest of the inner ring is solid foreground: that arc is net worth. When debts lead, the inner ring is full and the outer ring's empty track shows the shortfall. The compact total sits in the hole.
- **No labels sit around the ring.** A list beside it carries "You own", "You owe" and a bold "Net worth" row, each named part with its swatch and compact amount and each row's exact CLI figure in its `title`. As everywhere, Hide amounts masks the picture and the list; the screen reader gets the exact `Money` of every part from the list, and the SVG is `aria-hidden`.
- **The two sizes answer two screens.** A 184px donut is centred above the list below `sm`; from `sm` up a 220px donut sits left of the list. The other currencies stay in `focus.others` as they were.
- **Each side of the As-of reads the CLI's own rows.** Today reads `reads.netWorth.data.rows` in the currency of its first total; a past month reads its history Read the same way, with a liability's leading minus dropped as a formatting step ([ADR 0030](0030-a-direction-word-and-a-dropped-leading-minus-are-formatting-not-arithmetic.md)). A future month reads `planBalancesAt`'s plan-year-end balances and takes its total from the `monthly` row whose date is that year end, which may be unstated. A month that ran out or has no Read draws no donut.
- **A future month with no per-account split shows no donut.** It keeps the monthly row's answer, left aligned and without a minimum height, with "On 31 Mar 2030", and says "This plan states no account split for Mar 2030." in place of the old "Accounts are shown up to today."
- **A group states no total of its own.** The CLI gives no figure for "Other assets" or "Other debts", so the donut sizes the group with the placement numbers of its members and the list puts their exact figures in the row's `title` rather than inventing a sum.

## Superseded

`WealthChart`, `WealthBands`, `WealthAxis`, `WealthLegend`, `WealthTable`, the `wealth-*` view modules and `browser/net-worth-wealth.e2e.ts` are removed. The "Assets and liabilities" composition section in `NetWorthContent` goes too, leaving the CLI's note, the "Every account" table and the month-end table. `CompositionBars` and `LiabilityList` stay because the Overview's `AccountsCard` draws them.

## Consequences

- The page answers the owner's question in one picture; the six-month and plan-year history is still in the month-end table, not in a chart.
- The pure view model `composition-at.ts` picks the rows and the words; `donut-geometry.ts` places the arcs. Neither reads a clock, writes a file or does money arithmetic.
- A future month still shows the first plan-year end on or after the month, compared as text, exactly as ADR 0038 decided.
