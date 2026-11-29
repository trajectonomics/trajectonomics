---
status: superseded in part by [ADR 0044](0044-the-tax-walk-is-one-income-bar.md) (the tax walk)
---

# One waterfall chart for Cash flow and the tax walk

Cash flow drew its own waterfall: one layout in `src/lib/view/cashflow/waterfall.ts` and one SVG in `src/components/cashflow/`. The owner asked for "This tax year" to be a picture too — income, each deduction, taxable income and the tax — with the same chart rather than a second drawing ([ADR 0024](0024-the-tax-page-shows-the-walk-the-brackets-and-the-two-rates.md)).

## Decision

> There is one waterfall: pure geometry in `src/lib/chart/waterfall.ts`, its types in `src/lib/chart/waterfall-types.ts`, and one SVG in `src/components/chart/Waterfall.svelte` with `WaterfallColumn.svelte`. Cash flow and the Tax page supply entries and colours through thin wrappers.

- `waterfallLayout(entries, width, height, { short })` returns `columns`, `connectors` and `zeroY`. Cash flow's `waterfallColumns` and `waterfallConnectors` now call it, so that page's picture is unchanged.
- A `total` that is not the first entry is a **subtotal**: it stands on its own figure and resets the running level. Taxable income uses this after the deductions, so it closes the walk where the steps land. A `step` still walks down from the level above it; a `left` still ends there.
- A `result` stands on zero and takes no connector into it, as `unmet` already did. Tax due uses this: it is drawn from zero rather than from the taxable-income level, and no dashed level hangs in the gap.
- `entries` carry the CLI's decimal string as `amount`, and a number for placement only as `value`. No sum, difference or rounding reaches a figure a person reads ([ADR 0002](0002-the-cli-is-the-only-source-of-figures.md)); `toChartNumber` is the only conversion.
- `taxWalkEntries` in `src/lib/view/tax/walk-entries.ts` builds the Tax page's five entries from the Levy's walk and its `due`; `TaxWaterfall.svelte` gives income `fill-success/70`, deductions `fill-chart-2`, taxable income `fill-chart-1` and tax `fill-chart-4`. Orange stays out ([brand ADR 0006](../../../../packages/brand/docs/adr/0006-status-soft-and-chart-colours-and-the-mascot-join-the-brand.md)).
- The waterfall is `aria-hidden`; the walk's `<dl>` stays on the page as `sr-only`, so a screen reader still hears every figure. Hide amounts masks each label as it does on Cash flow.

## Consequences

- A chart change fixes both pages, and the browser helper `waterfallLabelProblems` checks both at 360px and 1280px in each theme.
- A new waterfall needs only entries and a `colourOf` callback; it does not need another layout or SVG.
