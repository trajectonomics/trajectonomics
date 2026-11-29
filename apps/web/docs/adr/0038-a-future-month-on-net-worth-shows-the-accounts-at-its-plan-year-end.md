---
status: accepted
---

# A future month on Net worth shows the Accounts at its plan-year end

[ADR 0033](0033-the-viewing-date-is-one-month-in-the-address.md) gives a future month on Net worth the `monthly` row's figure, with "Accounts are shown up to today." where the composition would be. That Read states no per-Account values. The plan's main projection does: its `balances` table states each Account at every annual roll-up's end ([cli ADR 0060](../../../cli/docs/adr/0060-a-real-asset-is-composed-of-existing-parts-and-projection-run-states-each-accounts-value.md)). The owner (2026-11-29) wants the future month to answer what it is made of.

## Decision

> A future month shows the `balances` rows at the end of the plan year that holds it, read from the plan's main projection. It picks the first balance date on or after the month's last day, compared as text, and shows those rows as the CLI stated them — divided into Assets and Debts by the `kind` in the plan's Scenario document. Nothing is summed: a liability's positive amount is what is owed, and a zero balance is left out. An Account the document does not list goes under Assets.

- One sentence names the date, the chosen month and the plan: "Your accounts at 31 Oct 2030, the end of the plan year that holds Jul 2030, in the plan base." The Assets are also drawn as the same composition bar today's page draws; no total is written above it.
- The amounts use the page's `Money` component, so Hide amounts masks them as everywhere else. Names come from the same Account-name lookup today's page uses, falling back to the id for an Account only the plan has (the Demo's `condo`).
- When the projection Read failed, has no `balances` table or states no date in the month's future, the page keeps ADR 0033's "Accounts are shown up to today." The focus figure and the month picker do not change.
- The model is pure (`src/lib/view/net-worth/plan-balances.ts`): no `Date`, no clock and no arithmetic on money, including where a balance is parsed to size a chart segment.

## Consequences

- A future month is no longer empty below its focus point: its composition comes from the same CLI figures as the projection, never from a new read or a calculation.
- The page shows one plan-year end for up to twelve months, as the projection states one; the sentence says which date it picked.

Two edges: a month whose plan-year end falls on or after the day the plan runs out shows the note instead, because those balances are what is left after the money ran out; and the last balances date is the horizon, so the last months of a partial final year read the horizon's balances.
