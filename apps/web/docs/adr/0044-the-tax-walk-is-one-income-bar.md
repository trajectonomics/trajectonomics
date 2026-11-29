---
status: accepted
---

# The tax walk is one income bar

The owner disliked the waterfall that [ADR 0040](0040-one-waterfall-chart-for-cash-flow-and-the-tax-walk.md) gave the Tax page. Cash flow keeps its waterfall. "This tax year" becomes one horizontal bar instead: assessable income cut into the three parts the CLI states, with the tax due under the taxable part.

## Decision

> The Tax page draws one income bar. `incomeBar(walk, due)` in `src/lib/view/tax/income-bar.ts` places the CLI's expenses, allowances and taxable income on the assessable bar, and the CLI's tax due under the taxable part. `TaxIncomeBar.svelte` draws it; every figure it prints comes from the CLI.

- The bar is assessable income throughout. Expenses, allowances and taxable income are laid left to right in that order; each is clamped to the room left, so deductions past the income cannot draw past the bar. Taxable income ends where assessable income ends.
- The tax starts where the taxable part starts and is clamped to the room left there. Its label sits after the bar when it fits (`start + width ≤ 70`) and before it otherwise.
- Only `toChartNumber` turns a money string into a number, and only to place a mark; every size is a percentage rounded to two decimals. The figures a person reads stay the CLI's decimal strings ([ADR 0002](0002-the-cli-is-the-only-source-of-figures.md)). The page never subtracts "kept" or "after tax": no field states such a figure.
- The bar is `aria-hidden`. The list below it stays on screen, now with a swatch per figure and a fifth line for Tax due, so a screen reader hears every amount including a zero allowance and a zero tax. `Money` hides the bar's compact labels with Hide amounts.
- The colours match the list's swatches: expenses `chart-2`, allowances `chart-3`, taxable `chart-1`, tax `chart-4`, and a muted bar underneath; each has a print variant. Orange and `chart-5` stay out ([brand ADR 0006](../../../../packages/brand/docs/adr/0006-status-soft-and-chart-colours-and-the-mascot-join-the-brand.md)).
- `Waterfall.svelte` and `src/lib/chart/waterfall.ts` stay: Cash flow uses them. `TaxWaterfall.svelte`, `walk-entries.ts` and the tax waterfall's browser check go away, and the browser check becomes `browser/tax-income-bar.e2e.ts`.

## Consequences

- ADR 0040's waterfall decision now applies to Cash flow only. Its tax half — `taxWalkEntries`, `TaxWaterfall.svelte` and the shared label check on the Tax page — is superseded by this one.
- The bar is checked at 360px and 1280px in both themes: three parts, the two labels inside the viewport, five rows in the list and no horizontal page overflow.
