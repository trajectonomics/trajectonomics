# Tax steps and their skips live in this browser

On 2026-11-29 the owner asked the Tax page for a "Lower your tax" checklist: the funds still to top up, the choice of funds to check, and the claims the plan does not state yet. Each step can be skipped, and a skip lasts only in this browser.

## Decision

The card is a pure view model in `src/lib/view/tax/`: `step-funds.ts` reads the allowance year that matches the focus's Return and `from`; `step-claims.ts` groups `scenario show`'s `taxAllowances` by `PLACE`; `steps.ts` orders funds, then the choice, then claims; `skips.ts` splits the steps and does the integer arithmetic on step counts. No money is added, subtracted or rounded: every figure is the CLI's decimal string, shortened only by `formatCompact` for a card heading.

A skip is stored in `localStorage` under `traj.taxSkips`, keyed by the Scenario id and the step key, with at most 500 keys (newest last). The one `TaxSkips` instance in `src/client/tax-skips.svelte.ts` follows the saved-charts precedent: a refused read leaves what this page already holds alone, and a refused write keeps the skip for this page only. Another `--port` is another address, so it starts with no skips even on the same machine.

The Scenario document is strict about its keys: it refuses an unknown one, so a skip cannot be written into a plan or the ledger. A skip is a view preference, not a plan fact — it changes neither a Read nor an Edit, and it is never sent to the server. The hosted Demo has the same store, so a skip works there too.

## Why not store a step's state in the plan

A skipped step is "I do not want to see this", not "I have done this". The CLI is the only source of what is done: a fund is done when its saving is zero, and a claim is done when the plan states every class of its group. Keeping the two apart means an Edit that changes the plan can make a step done without a skip ever being undone, and a skip in one browser never changes what another person sees.
