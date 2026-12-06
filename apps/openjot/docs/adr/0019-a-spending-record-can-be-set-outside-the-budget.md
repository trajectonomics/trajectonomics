---
status: accepted
---

# A spending record can be set outside the budget

Some spending is not the person's own: a gift the office will pay back, a deposit that is
returned, a purchase split across wallets people settle later. ADR 0013 already keeps the part
people owe back out of the budget, but some of it never becomes a debt to a Person. The owner
asked (2026-12-05) for a way to mark such a record by hand, for Home to hide what is outside
the budget, and for the record sheet to suggest who owes a new debt back.

## Decision

1. A spending record carries `out_of_budget`, set by the person. It is meaningful only on
   `kind = 'spending'`; every other kind stores 0 and ignores it. It is added by `init_db` as
   an in-place `ALTER TABLE records ADD COLUMN out_of_budget INTEGER NOT NULL DEFAULT 0`, so
   an older database reads every record as inside the budget.
2. This amends ADR 0013's rule 5: a spending record's **non-budget part** is its whole amount
   when `out_of_budget = 1`, else the sum of its debts' non-budget parts as before. Its
   **budget amount** stays `amount − non-budget part`, so a hand-marked record counts 0. Income
   keeps ADR 0015's rule.
3. The `record_non_budget` view, and every total, mirror and drilldown that reads it, follows
   the amended rule. A hand-marked record keeps its debts, but the debts are part of the same
   whole amount and are not counted again.
4. With Summary's "include non-budget" tick on, a hand-marked spending record's whole amount
   appears under the computed entry `nonbudget:manual` ("Not in budget" / "นอกงบ"), not under
   a debt-kind entry. With the tick off it is left out like any other non-budget part.
5. The record sheet's "Not in budget" switch shows ON, disabled, when the record's debts cover
   its amount (the same result, derived and not stored). When they cover part, the switch is
   off by default and its hint names the part already outside. The person can always set it on
   while the debts do not cover the full amount; turning the owed-back row on is what makes the
   record out of budget, and suggests the Person from the payee's last debt, else the latest.
6. Home's "Not in budget" hide switch is an eye button in the hero's top corner, beside
   search and the wallet filter, saved on the phone, and it follows the hand setting. The
   compact header that pins once Home scrolls carries the same eye beside its Summary button.
   The owner moved it there on 2026-12-06, from its own row above the first day group. On it
   hides spending whose budget amount is 0 and payback income, and shows a partly owed spending
   record's own share instead of its full amount. Hero and day totals are already budget totals
   and do not change. Off it keeps today's list and marks the rows that count nothing in the
   budget.
7. The backup keeps `outOfBudget`; a backup written before the field reads as 0.

## Considered options

- **A category for money that is not the person's.** Rejected for the same reason ADR 0013
  rejected a "Lent" category: one category cannot say both what was bought and whose money it
  was, and a record can be partly owed and partly hand-marked.
- **Storing the switch as "on" whenever debts cover the full amount.** Rejected: it would
  freeze a derived fact, and changing a debt later would leave the record wrongly out of
  budget. The sheet derives the disabled ON state from the rows instead.
