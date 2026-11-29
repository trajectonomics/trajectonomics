# The Tax focus is a stepped rate chart

On 2026-11-29 the owner asked that the Tax page's focus point show the marginal rate of each bracket as a step, instead of a bracket pyramid. The pyramid tapered each band by rate and labelled the marginal rate "Top rate", which was wrong: the top rate is the last bracket's rate, not the one the income reached ([web ADR 0002](0002-the-cli-is-the-only-source-of-figures.md)).

## Decision

`rateSteps(year)` in `src/lib/view/tax/rate-steps.ts` is the one pure view model for the picture. It draws brackets from zero up to the one whose `income` is above zero. Each step has the bracket's `rateBps` as its height against the last bracket's `rateBps`, its own `from`/`upTo` span as its width, and the share of that span the CLI's `income` filled. The x domain ends at the marginal bracket's `upTo`, or at `from + income` in the open top bracket, so the marker sits at the right edge there. Money strings stay the CLI's own; numbers are parsed only by `toChartNumber` to place marks, and a dashed ceiling line names the top rate.

`pickEdges` in `rate-edges.ts` keeps the taxable income's marker and only those bracket edges at least 12 percent from a label already kept, read right to left. Narrow steps lose their rate label unless they are the marginal bracket; the exact figures stay reachable behind a "Taxed at each rate" `<details>` in `FocusPoint`'s `aside`, outside the `aria-hidden` picture. The facts beside the chart read "Your rate", the effective-rate share and the room to the next rate; the last one is left out in the top bracket. A hand-written Levy still shows the rule line, because `rateSteps` returns null when it states no brackets.

The per-step geometry lives in `rate-step-geometry.ts` so the public view model stays inside the repository's 100-line limit; it is the same pure, number-placing code and prints no figure.

## Why not keep the pyramid

A pyramid measures rate by width and income by height, so a person reads the top rate where the marginal rate was written. A stepped chart puts income on x and rate on y, which is where the two figures the CLI states — `marginalRateBps` and `toNextBracket` — already live.

The browser check at 360px and 1280px in both themes measures overflow and every label's box, and keeps the Hide amounts check: a compact figure on the chart never replaces the exact string in the table or the screen-reader text.
